import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BUILT_IN_ROLE_PERMISSIONS,
  BuiltInRoleSlugs,
  type BuiltInRoleSlug,
  type RequestTenantContext,
} from '@tenanthub/authorization';
import { ErrorCodes } from '@tenanthub/contracts';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { RedisService } from '../../infrastructure/redis.service.js';

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async createTenant(
    actorUserId: string,
    input: { name: string; slug: string; timezone?: string; orgType?: string },
  ) {
    const slug = input.slug.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug)) {
      throw new DomainException(
        ErrorCodes.VALIDATION_ERROR,
        'Slug must be 3-50 lowercase alphanumeric characters or hyphens',
        HttpStatus.BAD_REQUEST,
      );
    }

    // 1. Create global tenant directory record & locate free plan version
    const { tenant, freePlanVersionId } = await this.prisma.withGlobal(async (tx) => {
      const existing = await tx.tenant.findUnique({ where: { slug } });
      if (existing) {
        throw new DomainException(
          ErrorCodes.CONFLICT,
          'A workspace with this slug already exists',
          HttpStatus.CONFLICT,
        );
      }

      const freePlan = await tx.plan.findUnique({
        where: { code: 'free' },
        include: {
          versions: {
            where: { isActive: true },
            orderBy: { version: 'desc' },
            take: 1,
          },
        },
      });
      const planVersionId = freePlan?.versions[0]?.id;
      if (!planVersionId) {
        throw new DomainException(
          ErrorCodes.DEPENDENCY_UNAVAILABLE,
          'Default free plan is not configured',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      const created = await tx.tenant.create({
        data: {
          name: input.name.trim(),
          slug,
          timezone: input.timezone ?? 'UTC',
          orgType: input.orgType ?? 'team',
          lifecycle: 'PROVISIONING',
        },
      });

      return { tenant: created, freePlanVersionId: planVersionId };
    });

    // 2. Provision tenant-scoped records inside RLS transaction
    try {
      await this.prisma.withTenant(tenant.id, async (tx) => {
        await tx.tenantSettings.create({
          data: { tenantId: tenant.id },
        });

        const now = new Date();
        const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        await tx.subscription.create({
          data: {
            tenantId: tenant.id,
            planVersionId: freePlanVersionId,
            provider: 'mock',
            providerSubscriptionId: `mock_sub_${tenant.id}`,
            status: 'active',
            cadence: 'monthly',
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
        });

        let ownerRoleId = '';
        for (const [roleSlug, perms] of Object.entries(BUILT_IN_ROLE_PERMISSIONS) as Array<
          [BuiltInRoleSlug, readonly string[]]
        >) {
          const role = await tx.tenantRole.create({
            data: {
              tenantId: tenant.id,
              slug: roleSlug,
              name: roleSlug.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
              isBuiltIn: true,
            },
          });
          if (roleSlug === BuiltInRoleSlugs.OWNER) {
            ownerRoleId = role.id;
          }
          await tx.tenantRolePermission.createMany({
            data: perms.map((permission) => ({
              tenantId: tenant.id,
              roleId: role.id,
              permission,
            })),
          });
        }

        const membership = await tx.tenantMembership.create({
          data: {
            tenantId: tenant.id,
            userId: actorUserId,
            state: 'ACTIVE',
          },
        });

        await tx.membershipRole.create({
          data: {
            tenantId: tenant.id,
            membershipId: membership.id,
            roleId: ownerRoleId,
          },
        });

        await tx.quotaCounter.createMany({
          data: [
            { tenantId: tenant.id, resourceType: 'ACTIVE_SEATS', usedValue: BigInt(1) },
            { tenantId: tenant.id, resourceType: 'ACTIVE_PROJECTS', usedValue: BigInt(0) },
            { tenantId: tenant.id, resourceType: 'STORAGE_BYTES', usedValue: BigInt(0) },
          ],
        });

        await tx.tenantAuditLog.create({
          data: {
            tenantId: tenant.id,
            actorId: actorUserId,
            action: 'tenant.created',
            resourceType: 'tenant',
            resourceId: tenant.id,
          },
        });

        await tx.outboxEvent.create({
          data: {
            tenantId: tenant.id,
            eventType: 'tenant.provisioned',
            payload: { tenantId: tenant.id, ownerUserId: actorUserId },
          },
        });
      });

      const activeTenant = await this.prisma.withGlobal((tx) =>
        tx.tenant.update({
          where: { id: tenant.id },
          data: { lifecycle: 'ACTIVE' },
        }),
      );

      return activeTenant;
    } catch (err) {
      // Mark failed provisioning rather than leaving a half-ready ACTIVE tenant
      await this.prisma.withGlobal((tx) =>
        tx.tenant.update({
          where: { id: tenant.id },
          data: { lifecycle: 'DELETED', deletedAt: new Date() },
        }),
      ).catch(() => undefined);
      throw err;
    }
  }

  async getTenantOverview(ctx: RequestTenantContext) {
    const [tenant, settings] = await Promise.all([
      this.prisma.withGlobal((tx) =>
        tx.tenant.findUnique({
          where: { id: ctx.tenantId },
          select: {
            id: true,
            slug: true,
            name: true,
            orgType: true,
            timezone: true,
            logoUrl: true,
            lifecycle: true,
            onboardingStep: true,
            onboardingComplete: true,
            createdAt: true,
          },
        }),
      ),
      this.prisma.withTenant(ctx.tenantId, (tx) =>
        tx.tenantSettings.findUnique({ where: { tenantId: ctx.tenantId } }),
      ),
    ]);

    return {
      tenant,
      settings,
      actor: {
        membershipId: ctx.membershipId,
        roleSlugs: ctx.roleSlugs,
        permissions: Array.from(ctx.permissions),
      },
    };
  }

  async updateSettings(
    ctx: RequestTenantContext,
    input: { name?: string; timezone?: string; primaryColor?: string },
  ) {
    if (input.name || input.timezone) {
      await this.prisma.withGlobal((tx) =>
        tx.tenant.update({
          where: { id: ctx.tenantId },
          data: {
            ...(input.name ? { name: input.name.trim() } : {}),
            ...(input.timezone ? { timezone: input.timezone } : {}),
          },
        }),
      );
    }

    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const settings = await tx.tenantSettings.update({
        where: { tenantId: ctx.tenantId },
        data: {
          ...(input.primaryColor ? { primaryColor: input.primaryColor } : {}),
        },
      });
      await tx.tenantAuditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          action: 'tenant.settings.updated',
          resourceType: 'tenant',
          resourceId: ctx.tenantId,
          correlationId: ctx.requestId,
        },
      });
      return settings;
    });
  }

  async transferOwnership(ctx: RequestTenantContext, targetMembershipId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const ownerRole = await tx.tenantRole.findUnique({
        where: { tenantId_slug: { tenantId: ctx.tenantId, slug: BuiltInRoleSlugs.OWNER } },
      });
      const adminRole = await tx.tenantRole.findUnique({
        where: { tenantId_slug: { tenantId: ctx.tenantId, slug: BuiltInRoleSlugs.ADMIN } },
      });
      if (!ownerRole || !adminRole) {
        throw new DomainException(
          ErrorCodes.DEPENDENCY_UNAVAILABLE,
          'Built-in roles missing',
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }

      const targetMembership = await tx.tenantMembership.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: targetMembershipId } },
      });

      if (!targetMembership || targetMembership.state !== 'ACTIVE') {
        throw new DomainException(
          ErrorCodes.NOT_FOUND,
          'Target active member not found',
          HttpStatus.NOT_FOUND,
        );
      }

      if (targetMembership.id === ctx.membershipId) {
        throw new DomainException(
          ErrorCodes.VALIDATION_ERROR,
          'Cannot transfer ownership to yourself',
          HttpStatus.BAD_REQUEST,
        );
      }

      // Grant owner role to target, replace current actor's owner role with admin
      await tx.membershipRole.upsert({
        where: {
          tenantId_membershipId_roleId: {
            tenantId: ctx.tenantId,
            membershipId: targetMembership.id,
            roleId: ownerRole.id,
          },
        },
        update: {},
        create: {
          tenantId: ctx.tenantId,
          membershipId: targetMembership.id,
          roleId: ownerRole.id,
        },
      });

      await tx.membershipRole.deleteMany({
        where: {
          tenantId: ctx.tenantId,
          membershipId: ctx.membershipId,
          roleId: ownerRole.id,
        },
      });

      await tx.membershipRole.upsert({
        where: {
          tenantId_membershipId_roleId: {
            tenantId: ctx.tenantId,
            membershipId: ctx.membershipId,
            roleId: adminRole.id,
          },
        },
        update: {},
        create: {
          tenantId: ctx.tenantId,
          membershipId: ctx.membershipId,
          roleId: adminRole.id,
        },
      });

      await tx.tenantAuditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          action: 'tenant.ownership.transferred',
          resourceType: 'membership',
          resourceId: targetMembership.id,
          correlationId: ctx.requestId,
        },
      });

      await this.redis.del(
        `authz:v1:${ctx.tenantId}:${ctx.actorId}`,
        `authz:v1:${ctx.tenantId}:${targetMembership.userId}`,
      );

      return { transferredToMembershipId: targetMembership.id };
    });
  }

  async requestDeletion(ctx: RequestTenantContext) {
    await this.prisma.withGlobal((tx) =>
      tx.tenant.update({
        where: { id: ctx.tenantId },
        data: { lifecycle: 'DELETION_PENDING' },
      }),
    );

    await this.prisma.withTenant(ctx.tenantId, async (tx) => {
      await tx.tenantAuditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          action: 'tenant.deletion.requested',
          resourceType: 'tenant',
          resourceId: ctx.tenantId,
          correlationId: ctx.requestId,
        },
      });
      await tx.outboxEvent.create({
        data: {
          tenantId: ctx.tenantId,
          eventType: 'tenant.deletion_requested',
          payload: { tenantId: ctx.tenantId, actorId: ctx.actorId },
        },
      });
    });

    return { status: 'DELETION_PENDING' };
  }
}

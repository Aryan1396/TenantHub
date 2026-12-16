import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BuiltInRoleSlugs,
  canDelegatePermissions,
  type PermissionCode,
  type RequestTenantContext,
} from '@tenanthub/authorization';
import { ErrorCodes } from '@tenanthub/contracts';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { RedisService } from '../../infrastructure/redis.service.js';
import { QuotasService } from '../quotas/quotas.service.js';

@Injectable()
export class MembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly quotas: QuotasService,
  ) {}

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  async listMembers(ctx: RequestTenantContext, search?: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const memberships = await tx.tenantMembership.findMany({
        where: {
          tenantId: ctx.tenantId,
          state: { not: 'REMOVED' },
          ...(search
            ? {
                user: {
                  OR: [
                    { name: { contains: search, mode: 'insensitive' } },
                    { email: { contains: search, mode: 'insensitive' } },
                  ],
                },
              }
            : {}),
        },
        include: {
          user: { select: { id: true, email: true, name: true, avatarUrl: true } },
          roles: {
            include: {
              role: { select: { id: true, slug: true, name: true, isBuiltIn: true } },
            },
          },
        },
        orderBy: { joinedAt: 'asc' },
      });

      return memberships.map((m) => ({
        id: m.id,
        state: m.state,
        joinedAt: m.joinedAt,
        user: m.user,
        roles: m.roles.map((r) => r.role),
      }));
    });
  }

  async assignRole(ctx: RequestTenantContext, membershipId: string, roleId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const targetMembership = await tx.tenantMembership.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: membershipId } },
        include: { roles: { include: { role: true } } },
      });

      if (!targetMembership || targetMembership.state === 'REMOVED') {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Member not found', HttpStatus.NOT_FOUND);
      }

      const targetRole = await tx.tenantRole.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: roleId } },
        include: { permissions: true },
      });

      if (!targetRole) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Role not found', HttpStatus.NOT_FOUND);
      }

      // Prevent privilege escalation: actor must hold all permissions of the role being assigned
      const targetPerms = targetRole.permissions.map((p) => p.permission as PermissionCode);
      const delegation = canDelegatePermissions(ctx, targetPerms);
      if (!delegation.allowed) {
        throw new DomainException(
          ErrorCodes.PERMISSION_DENIED,
          delegation.reason ?? 'Cannot assign a role with higher privileges than your own',
          HttpStatus.FORBIDDEN,
        );
      }

      // Protect last owner invariant if removing owner role
      const currentlyOwner = targetMembership.roles.some(
        (r) => r.role.slug === BuiltInRoleSlugs.OWNER,
      );
      if (currentlyOwner && targetRole.slug !== BuiltInRoleSlugs.OWNER) {
        await this.assertNotLastOwner(tx, ctx.tenantId, membershipId);
      }

      // Replace roles atomically
      await tx.membershipRole.deleteMany({
        where: { tenantId: ctx.tenantId, membershipId },
      });

      await tx.membershipRole.create({
        data: { tenantId: ctx.tenantId, membershipId, roleId },
      });

      await tx.tenantMembership.update({
        where: { id: membershipId },
        data: { authVersion: { increment: 1 } },
      });

      await tx.tenantAuditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          action: 'member.role.assigned',
          resourceType: 'membership',
          resourceId: membershipId,
          correlationId: ctx.requestId,
          metadata: { roleId, roleSlug: targetRole.slug },
        },
      });

      await this.redis.del(`authz:v1:${ctx.tenantId}:${targetMembership.userId}`);
      return { membershipId, roleId };
    });
  }

  async removeMember(ctx: RequestTenantContext, membershipId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const target = await tx.tenantMembership.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: membershipId } },
        include: { roles: { include: { role: true } } },
      });

      if (!target || target.state === 'REMOVED') {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Member not found', HttpStatus.NOT_FOUND);
      }

      const isTargetOwner = target.roles.some((r) => r.role.slug === BuiltInRoleSlugs.OWNER);
      if (isTargetOwner) {
        await this.assertNotLastOwner(tx, ctx.tenantId, membershipId);
      }

      await tx.tenantMembership.update({
        where: { id: membershipId },
        data: { state: 'REMOVED', authVersion: { increment: 1 } },
      });

      await this.quotas.releaseCapacity(
        tx,
        ctx.tenantId,
        'ACTIVE_SEATS',
        1,
        `seat_release:${membershipId}:${Date.now()}`,
      );

      await tx.tenantAuditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          action: 'member.removed',
          resourceType: 'membership',
          resourceId: membershipId,
          correlationId: ctx.requestId,
        },
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: ctx.tenantId,
          eventType: 'member.removed',
          payload: { tenantId: ctx.tenantId, userId: target.userId, membershipId },
        },
      });

      await this.redis.del(`authz:v1:${ctx.tenantId}:${target.userId}`);
      return { removed: true };
    });
  }

  private async assertNotLastOwner(
    tx: Parameters<Parameters<PrismaService['withTenant']>[1]>[0],
    tenantId: string,
    excludingMembershipId: string,
  ): Promise<void> {
    // Lock owner membership_roles rows to prevent concurrent last-owner demotion/removal
    const otherOwners = await tx.$queryRaw<Array<{ membership_id: string }>>`
      SELECT mr.membership_id
      FROM membership_roles mr
      JOIN tenant_roles tr ON tr.tenant_id = mr.tenant_id AND tr.id = mr.role_id
      JOIN tenant_memberships tm ON tm.tenant_id = mr.tenant_id AND tm.id = mr.membership_id
      WHERE mr.tenant_id = ${tenantId}::uuid
        AND tr.slug = 'owner'
        AND tm.state = 'ACTIVE'
        AND mr.membership_id <> ${excludingMembershipId}::uuid
      FOR UPDATE
    `;

    if (otherOwners.length === 0) {
      throw new DomainException(
        ErrorCodes.LAST_OWNER_PROTECTED,
        'Cannot remove or demote the last active owner of the workspace',
        HttpStatus.CONFLICT,
      );
    }
  }

  async createInvitation(
    ctx: RequestTenantContext,
    input: { email: string; roleId: string },
  ) {
    const email = input.email.trim().toLowerCase();
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);

    const invitation = await this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const role = await tx.tenantRole.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: input.roleId } },
        include: { permissions: true },
      });

      if (!role) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Role not found', HttpStatus.NOT_FOUND);
      }

      const delegation = canDelegatePermissions(
        ctx,
        role.permissions.map((p) => p.permission as PermissionCode),
      );
      if (!delegation.allowed) {
        throw new DomainException(
          ErrorCodes.PERMISSION_DENIED,
          delegation.reason ?? 'Cannot invite with a role higher than your own',
          HttpStatus.FORBIDDEN,
        );
      }

      const created = await tx.tenantInvitation.create({
        data: {
          tenantId: ctx.tenantId,
          email,
          roleId: role.id,
          invitedById: ctx.actorId,
          tokenHash,
          state: 'PENDING',
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: ctx.tenantId,
          eventType: 'invitation.created',
          payload: {
            tenantId: ctx.tenantId,
            invitationId: created.id,
            email,
            ...(process.env.NODE_ENV !== 'production' ? { token: rawToken } : {}),
          },
        },
      });

      return created;
    });

    return {
      id: invitation.id,
      email: invitation.email,
      state: invitation.state,
      expiresAt: invitation.expiresAt,
      ...(process.env.NODE_ENV !== 'production' ? { inviteToken: rawToken } : {}),
    };
  }

  async listInvitations(ctx: RequestTenantContext) {
    return this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.tenantInvitation.findMany({
        where: { tenantId: ctx.tenantId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          roleId: true,
          state: true,
          expiresAt: true,
          acceptedAt: true,
          createdAt: true,
        },
      }),
    );
  }

  async revokeInvitation(ctx: RequestTenantContext, invitationId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const inv = await tx.tenantInvitation.findUnique({
        where: { id: invitationId },
      });
      if (!inv || inv.tenantId !== ctx.tenantId) {
        throw new DomainException(
          ErrorCodes.NOT_FOUND,
          'Invitation not found',
          HttpStatus.NOT_FOUND,
        );
      }
      if (inv.state !== 'PENDING') {
        throw new DomainException(
          ErrorCodes.INVALID_STATE_TRANSITION,
          'Only pending invitations can be revoked',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      return tx.tenantInvitation.update({
        where: { id: invitationId },
        data: { state: 'REVOKED' },
      });
    });
  }

  /**
   * Accepts an invitation atomically:
   * 1. Looks up invitation by tokenHash.
   * 2. Verifies recipient email matches authenticated user.
   * 3. Inside `withTenant`, locks & consumes invitation atomically (`WHERE state = 'PENDING'`),
   *    reserves `ACTIVE_SEATS` quota, and creates/reactivates membership + role.
   */
  async acceptInvitation(actorUserId: string, actorEmail: string, rawToken: string) {
    const tokenHash = this.hashToken(rawToken);
    const invLookup = await this.prisma.withGlobal(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.invite_token_hash', ${tokenHash}, true)`;
      return tx.tenantInvitation.findUnique({ where: { tokenHash } });
    });

    if (!invLookup) {
      throw new DomainException(
        ErrorCodes.NOT_FOUND,
        'Invitation not found',
        HttpStatus.NOT_FOUND,
      );
    }

    if (invLookup.email.toLowerCase() !== actorEmail.toLowerCase()) {
      throw new DomainException(
        ErrorCodes.FORBIDDEN,
        'This invitation was issued for a different email address',
        HttpStatus.FORBIDDEN,
      );
    }

    return this.prisma.withTenant(invLookup.tenantId, async (tx) => {
      // Atomic state transition prevents race conditions on double acceptance
      const updated = await tx.tenantInvitation.updateMany({
        where: {
          id: invLookup.id,
          tenantId: invLookup.tenantId,
          state: 'PENDING',
          expiresAt: { gt: new Date() },
        },
        data: { state: 'ACCEPTED', acceptedAt: new Date() },
      });

      if (updated.count === 0) {
        throw new DomainException(
          ErrorCodes.CONFLICT,
          'Invitation is no longer valid, already accepted, or expired',
          HttpStatus.CONFLICT,
        );
      }

      const existingMembership = await tx.tenantMembership.findUnique({
        where: {
          tenantId_userId: { tenantId: invLookup.tenantId, userId: actorUserId },
        },
      });

      if (existingMembership?.state === 'ACTIVE') {
        throw new DomainException(
          ErrorCodes.CONFLICT,
          'You are already an active member of this workspace',
          HttpStatus.CONFLICT,
        );
      }

      // Enforce strict seat quota under FOR UPDATE lock
      await this.quotas.reserveCapacity(
        tx,
        invLookup.tenantId,
        'ACTIVE_SEATS',
        1,
        `invite_accept:${invLookup.id}`,
      );

      const membership = existingMembership
        ? await tx.tenantMembership.update({
            where: { id: existingMembership.id },
            data: { state: 'ACTIVE', authVersion: { increment: 1 } },
          })
        : await tx.tenantMembership.create({
            data: {
              tenantId: invLookup.tenantId,
              userId: actorUserId,
              state: 'ACTIVE',
            },
          });

      await tx.membershipRole.upsert({
        where: {
          tenantId_membershipId_roleId: {
            tenantId: invLookup.tenantId,
            membershipId: membership.id,
            roleId: invLookup.roleId,
          },
        },
        update: {},
        create: {
          tenantId: invLookup.tenantId,
          membershipId: membership.id,
          roleId: invLookup.roleId,
        },
      });

      await tx.tenantAuditLog.create({
        data: {
          tenantId: invLookup.tenantId,
          actorId: actorUserId,
          action: 'invitation.accepted',
          resourceType: 'membership',
          resourceId: membership.id,
        },
      });

      await this.redis.del(`authz:v1:${invLookup.tenantId}:${actorUserId}`);
      return { tenantId: invLookup.tenantId, membershipId: membership.id };
    });
  }

  async listRoles(ctx: RequestTenantContext) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const roles = await tx.tenantRole.findMany({
        where: { tenantId: ctx.tenantId },
        include: { permissions: { select: { permission: true } } },
        orderBy: [{ isBuiltIn: 'desc' }, { name: 'asc' }],
      });
      return roles.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        description: r.description,
        isBuiltIn: r.isBuiltIn,
        permissions: r.permissions.map((p) => p.permission),
      }));
    });
  }

  async createCustomRole(
    ctx: RequestTenantContext,
    input: { name: string; description?: string; permissions: PermissionCode[] },
  ) {
    const delegation = canDelegatePermissions(ctx, input.permissions);
    if (!delegation.allowed) {
      throw new DomainException(
        ErrorCodes.PERMISSION_DENIED,
        delegation.reason ?? 'Cannot create role with unheld permissions',
        HttpStatus.FORBIDDEN,
      );
    }

    const slug = `custom_${input.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')}`;

    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const existing = await tx.tenantRole.findUnique({
        where: { tenantId_slug: { tenantId: ctx.tenantId, slug } },
      });
      if (existing) {
        throw new DomainException(
          ErrorCodes.CONFLICT,
          'A role with this name already exists',
          HttpStatus.CONFLICT,
        );
      }

      const role = await tx.tenantRole.create({
        data: {
          tenantId: ctx.tenantId,
          slug,
          name: input.name.trim(),
          description: input.description,
          isBuiltIn: false,
        },
      });

      if (input.permissions.length > 0) {
        await tx.tenantRolePermission.createMany({
          data: input.permissions.map((permission) => ({
            tenantId: ctx.tenantId,
            roleId: role.id,
            permission,
          })),
        });
      }

      await tx.tenantAuditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          action: 'role.created',
          resourceType: 'role',
          resourceId: role.id,
          correlationId: ctx.requestId,
        },
      });

      return { ...role, permissions: input.permissions };
    });
  }
}

import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  evaluatePermission,
  type PermissionCode,
  type RequestTenantContext,
} from '@tenanthub/authorization';
import {
  ErrorCodes,
  type FeatureCode,
  type MembershipState,
  type TenantLifecycleState,
} from '@tenanthub/contracts';
import { assertValidUuid } from '@tenanthub/database';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { RedisService } from '../../infrastructure/redis.service.js';
import { MetricsService } from '../../infrastructure/metrics.service.js';
import {
  type AuthenticatedUser,
  REQUIRED_ENTITLEMENT_KEY,
  REQUIRED_PERMISSION_KEY,
} from '../decorators/auth.decorators.js';
import { DomainException } from '../exceptions/domain.exception.js';

interface CachedAuthz {
  membershipId: string;
  membershipState: MembershipState;
  authVersion: number;
  roleSlugs: string[];
  permissions: PermissionCode[];
}

@Injectable()
export class TenantContextGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly metrics: MetricsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      Request & {
        user?: AuthenticatedUser;
        tenantContext?: RequestTenantContext;
        requestId?: string;
      }
    >();

    const user = req.user;
    if (!user) {
      throw new DomainException(
        ErrorCodes.UNAUTHORIZED,
        'Authentication required',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const paramTenantId = req.params.tenantId;
    const rawTenantId = Array.isArray(paramTenantId) ? paramTenantId[0] : paramTenantId;
    if (!rawTenantId) {
      throw new DomainException(
        ErrorCodes.TENANT_CONTEXT_REQUIRED,
        'Tenant ID is required in route',
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      assertValidUuid(rawTenantId, 'tenantId');
    } catch {
      throw new DomainException(
        ErrorCodes.NOT_FOUND,
        'Workspace not found',
        HttpStatus.NOT_FOUND,
      );
    }

    // Reject if a forged x-tenant-id header disagrees with the canonical route tenantId
    const headerTenantId = req.header('x-tenant-id');
    if (headerTenantId && headerTenantId !== rawTenantId) {
      this.metrics.tenantDenialsTotal.inc({ reason: 'tenant_mismatch' });
      throw new DomainException(
        ErrorCodes.TENANT_MISMATCH,
        'Tenant header does not match route tenant',
        HttpStatus.FORBIDDEN,
      );
    }

    // 1. Resolve tenant metadata
    const tenant = await this.prisma.withGlobal((tx) =>
      tx.tenant.findUnique({
        where: { id: rawTenantId },
        select: { id: true, slug: true, lifecycle: true },
      }),
    );

    if (!tenant || tenant.lifecycle === 'DELETED') {
      this.metrics.tenantDenialsTotal.inc({ reason: 'tenant_not_found' });
      throw new DomainException(
        ErrorCodes.NOT_FOUND,
        'Workspace not found',
        HttpStatus.NOT_FOUND,
      );
    }

    // 2. Resolve active membership & permissions (with Redis cache keyed by tenant + user)
    const cacheKey = `authz:v1:${tenant.id}:${user.userId}`;
    let authz = await this.redis.getJson<CachedAuthz>(cacheKey);

    if (!authz) {
      authz = await this.prisma.withTenant(tenant.id, async (tx) => {
        const membership = await tx.tenantMembership.findUnique({
          where: {
            tenantId_userId: {
              tenantId: tenant.id,
              userId: user.userId,
            },
          },
          include: {
            roles: {
              include: {
                role: {
                  include: {
                    permissions: true,
                  },
                },
              },
            },
          },
        });

        if (!membership) return null;

        const roleSlugs = membership.roles.map((mr) => mr.role.slug);
        const permSet = new Set<PermissionCode>();
        for (const mr of membership.roles) {
          for (const rp of mr.role.permissions) {
            permSet.add(rp.permission as PermissionCode);
          }
        }

        return {
          membershipId: membership.id,
          membershipState: membership.state as MembershipState,
          authVersion: membership.authVersion,
          roleSlugs,
          permissions: Array.from(permSet),
        };
      });

      if (authz) {
        await this.redis.setJson(cacheKey, authz, 30);
      }
    }

    if (!authz || authz.membershipState !== 'ACTIVE') {
      this.metrics.tenantDenialsTotal.inc({ reason: 'not_active_member' });
      // Return 404 to avoid leaking existence of foreign tenants
      throw new DomainException(
        ErrorCodes.NOT_FOUND,
        'Workspace not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const tenantCtx: RequestTenantContext = {
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      tenantLifecycle: tenant.lifecycle as TenantLifecycleState,
      actorId: user.userId,
      membershipId: authz.membershipId,
      membershipState: authz.membershipState,
      authVersion: authz.authVersion,
      requestId: req.requestId ?? 'unknown',
      roleSlugs: authz.roleSlugs,
      permissions: new Set(authz.permissions),
    };

    // 3. Evaluate required permission if decorated
    const requiredPermission = this.reflector.getAllAndOverride<PermissionCode | undefined>(
      REQUIRED_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredPermission) {
      const result = evaluatePermission(tenantCtx, requiredPermission);
      if (!result.allowed) {
        this.metrics.tenantDenialsTotal.inc({ reason: 'permission_denied' });
        if (tenant.lifecycle === 'SUSPENDED') {
          throw new DomainException(
            ErrorCodes.TENANT_SUSPENDED,
            result.reason ?? 'Workspace is suspended',
            HttpStatus.FORBIDDEN,
          );
        }
        throw new DomainException(
          ErrorCodes.PERMISSION_DENIED,
          result.reason ?? 'Insufficient permissions',
          HttpStatus.FORBIDDEN,
        );
      }
    }

    // 4. Evaluate required plan entitlement if decorated
    const requiredEntitlement = this.reflector.getAllAndOverride<FeatureCode | undefined>(
      REQUIRED_ENTITLEMENT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredEntitlement) {
      const entitled = await this.checkEntitlement(tenant.id, requiredEntitlement);
      if (!entitled) {
        throw new DomainException(
          ErrorCodes.ENTITLEMENT_REQUIRED,
          `Your current plan does not include feature "${requiredEntitlement}". Please upgrade your workspace plan.`,
          HttpStatus.FORBIDDEN,
          { feature: requiredEntitlement },
        );
      }
    }

    req.tenantContext = tenantCtx;
    return true;
  }

  private async checkEntitlement(tenantId: string, featureCode: FeatureCode): Promise<boolean> {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const now = new Date();
      // Check tenant-specific override first
      const override = await tx.entitlementOverride.findFirst({
        where: {
          tenantId,
          featureCode,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        orderBy: { createdAt: 'desc' },
      });

      if (override && override.enabled !== null) {
        return override.enabled;
      }

      const sub = await tx.subscription.findUnique({
        where: { tenantId },
      });
      if (!sub) return false;

      // Active, trialing, or within grace period
      const isEntitledStatus =
        sub.status === 'active' ||
        sub.status === 'trialing' ||
        (sub.status === 'past_due' && sub.graceEndsAt && sub.graceEndsAt > now);

      if (!isEntitledStatus) {
        // Fallback to free plan entitlements if subscription is canceled/unpaid
        const freePlan = await tx.planEntitlement.findFirst({
          where: {
            featureCode,
            enabled: true,
            planVersion: { plan: { code: 'free' }, isActive: true },
          },
        });
        return Boolean(freePlan);
      }

      const ent = await tx.planEntitlement.findUnique({
        where: {
          planVersionId_featureCode: {
            planVersionId: sub.planVersionId,
            featureCode,
          },
        },
      });
      return Boolean(ent?.enabled);
    });
  }
}

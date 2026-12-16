import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_ROLE_PERMISSIONS,
  canDelegatePermissions,
  evaluatePermission,
  Permissions,
  type RequestTenantContext,
} from './index.js';

function makeCtx(overrides: Partial<RequestTenantContext> = {}): RequestTenantContext {
  return {
    tenantId: '11111111-1111-1111-1111-111111111111',
    tenantSlug: 'acme',
    tenantLifecycle: 'ACTIVE',
    actorId: '22222222-2222-2222-2222-222222222222',
    membershipId: '33333333-3333-3333-3333-333333333333',
    membershipState: 'ACTIVE',
    authVersion: 1,
    requestId: 'req-1',
    roleSlugs: ['member'],
    permissions: new Set(BUILT_IN_ROLE_PERMISSIONS.member),
    ...overrides,
  };
}

describe('evaluatePermission', () => {
  it('allows permitted action on active tenant and active membership', () => {
    const ctx = makeCtx();
    expect(evaluatePermission(ctx, Permissions.TASK_CREATE).allowed).toBe(true);
  });

  it('denies cross-tenant resource access even if permission is held', () => {
    const ctx = makeCtx({
      roleSlugs: ['owner'],
      permissions: new Set(BUILT_IN_ROLE_PERMISSIONS.owner),
    });
    const res = evaluatePermission(ctx, Permissions.PROJECT_READ, {
      tenantId: '99999999-9999-9999-9999-999999999999',
    });
    expect(res.allowed).toBe(false);
  });

  it('enforces private project visibility for non-members (even admins)', () => {
    const ctx = makeCtx({
      roleSlugs: ['admin'],
      permissions: new Set(BUILT_IN_ROLE_PERMISSIONS.admin),
    });
    const denied = evaluatePermission(ctx, Permissions.PROJECT_READ, {
      projectVisibility: 'PRIVATE',
      isProjectMember: false,
    });
    expect(denied.allowed).toBe(false);

    const allowed = evaluatePermission(ctx, Permissions.PROJECT_READ, {
      projectVisibility: 'PRIVATE',
      isProjectMember: true,
    });
    expect(allowed.allowed).toBe(true);
  });

  it('allows only billing/export/audit/read on suspended tenants', () => {
    const ctx = makeCtx({
      tenantLifecycle: 'SUSPENDED',
      roleSlugs: ['owner'],
      permissions: new Set(BUILT_IN_ROLE_PERMISSIONS.owner),
    });
    expect(evaluatePermission(ctx, Permissions.TASK_CREATE).allowed).toBe(false);
    expect(evaluatePermission(ctx, Permissions.BILLING_MANAGE).allowed).toBe(true);
    expect(evaluatePermission(ctx, Permissions.EXPORT_CREATE).allowed).toBe(true);
  });

  it('prevents privilege escalation in role delegation', () => {
    const adminCtx = makeCtx({
      roleSlugs: ['admin'],
      permissions: new Set(BUILT_IN_ROLE_PERMISSIONS.admin),
    });
    expect(
      canDelegatePermissions(adminCtx, [Permissions.TENANT_OWNERSHIP_TRANSFER]).allowed,
    ).toBe(false);
    expect(canDelegatePermissions(adminCtx, [Permissions.PROJECT_CREATE]).allowed).toBe(true);
  });
});

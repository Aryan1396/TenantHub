import type { MembershipState, TenantLifecycleState } from '@tenanthub/contracts';

export const Permissions = {
  // Tenant
  TENANT_READ: 'tenant.read',
  TENANT_SETTINGS_UPDATE: 'tenant.settings.update',
  TENANT_SUSPEND_REQUEST: 'tenant.suspend.request',
  TENANT_OWNERSHIP_TRANSFER: 'tenant.ownership.transfer',
  TENANT_DELETE_REQUEST: 'tenant.delete.request',

  // Members
  MEMBER_READ: 'member.read',
  MEMBER_INVITE: 'member.invite',
  MEMBER_ROLE_ASSIGN: 'member.role.assign',
  MEMBER_SUSPEND: 'member.suspend',
  MEMBER_REMOVE: 'member.remove',

  // Roles
  ROLE_READ: 'role.read',
  ROLE_CREATE: 'role.create',
  ROLE_UPDATE: 'role.update',
  ROLE_DELETE: 'role.delete',
  ROLE_ASSIGN: 'role.assign',

  // Teams
  TEAM_READ: 'team.read',
  TEAM_CREATE: 'team.create',
  TEAM_UPDATE: 'team.update',
  TEAM_DELETE: 'team.delete',
  TEAM_MEMBER_MANAGE: 'team.member.manage',

  // Projects
  PROJECT_READ: 'project.read',
  PROJECT_CREATE: 'project.create',
  PROJECT_UPDATE: 'project.update',
  PROJECT_ARCHIVE: 'project.archive',
  PROJECT_DELETE: 'project.delete',
  PROJECT_MEMBER_MANAGE: 'project.member.manage',

  // Tasks
  TASK_READ: 'task.read',
  TASK_CREATE: 'task.create',
  TASK_UPDATE: 'task.update',
  TASK_ASSIGN: 'task.assign',
  TASK_MOVE: 'task.move',
  TASK_DELETE: 'task.delete',

  // Comments
  COMMENT_READ: 'comment.read',
  COMMENT_CREATE: 'comment.create',
  COMMENT_UPDATE_OWN: 'comment.update.own',
  COMMENT_MODERATE: 'comment.moderate',

  // Files
  FILE_READ: 'file.read',
  FILE_UPLOAD: 'file.upload',
  FILE_DELETE: 'file.delete',

  // Billing & Usage
  BILLING_READ: 'billing.read',
  BILLING_MANAGE: 'billing.manage',
  USAGE_READ: 'usage.read',

  // Audit, Reports, Exports & Integrations
  AUDIT_READ: 'audit.read',
  REPORT_READ: 'report.read',
  EXPORT_CREATE: 'export.create',
  INTEGRATION_MANAGE: 'integration.manage',
} as const;

export type PermissionCode = (typeof Permissions)[keyof typeof Permissions];

export const ALL_PERMISSIONS: readonly PermissionCode[] = Object.values(Permissions);

export const OWNER_ONLY_PERMISSIONS: ReadonlySet<PermissionCode> = new Set([
  Permissions.TENANT_OWNERSHIP_TRANSFER,
  Permissions.TENANT_DELETE_REQUEST,
  Permissions.TENANT_SUSPEND_REQUEST,
]);

export const BuiltInRoleSlugs = {
  OWNER: 'owner',
  ADMIN: 'admin',
  MANAGER: 'manager',
  MEMBER: 'member',
  GUEST: 'guest',
  BILLING_ADMIN: 'billing_admin',
} as const;

export type BuiltInRoleSlug = (typeof BuiltInRoleSlugs)[keyof typeof BuiltInRoleSlugs];

export const BUILT_IN_ROLE_PERMISSIONS: Record<BuiltInRoleSlug, readonly PermissionCode[]> = {
  owner: [...ALL_PERMISSIONS],
  admin: ALL_PERMISSIONS.filter(
    (p) => !OWNER_ONLY_PERMISSIONS.has(p) && p !== Permissions.BILLING_MANAGE,
  ),
  manager: [
    Permissions.TENANT_READ,
    Permissions.MEMBER_READ,
    Permissions.ROLE_READ,
    Permissions.TEAM_READ,
    Permissions.TEAM_MEMBER_MANAGE,
    Permissions.PROJECT_READ,
    Permissions.PROJECT_CREATE,
    Permissions.PROJECT_UPDATE,
    Permissions.PROJECT_ARCHIVE,
    Permissions.PROJECT_MEMBER_MANAGE,
    Permissions.TASK_READ,
    Permissions.TASK_CREATE,
    Permissions.TASK_UPDATE,
    Permissions.TASK_ASSIGN,
    Permissions.TASK_MOVE,
    Permissions.TASK_DELETE,
    Permissions.COMMENT_READ,
    Permissions.COMMENT_CREATE,
    Permissions.COMMENT_UPDATE_OWN,
    Permissions.COMMENT_MODERATE,
    Permissions.FILE_READ,
    Permissions.FILE_UPLOAD,
    Permissions.FILE_DELETE,
    Permissions.USAGE_READ,
    Permissions.REPORT_READ,
    Permissions.EXPORT_CREATE,
  ],
  member: [
    Permissions.TENANT_READ,
    Permissions.MEMBER_READ,
    Permissions.TEAM_READ,
    Permissions.PROJECT_READ,
    Permissions.TASK_READ,
    Permissions.TASK_CREATE,
    Permissions.TASK_UPDATE,
    Permissions.TASK_ASSIGN,
    Permissions.TASK_MOVE,
    Permissions.COMMENT_READ,
    Permissions.COMMENT_CREATE,
    Permissions.COMMENT_UPDATE_OWN,
    Permissions.FILE_READ,
    Permissions.FILE_UPLOAD,
  ],
  guest: [
    Permissions.TENANT_READ,
    Permissions.PROJECT_READ,
    Permissions.TASK_READ,
    Permissions.COMMENT_READ,
    Permissions.FILE_READ,
  ],
  billing_admin: [
    Permissions.TENANT_READ,
    Permissions.BILLING_READ,
    Permissions.BILLING_MANAGE,
    Permissions.USAGE_READ,
  ],
};

export interface RequestTenantContext {
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantLifecycle: TenantLifecycleState;
  readonly actorId: string;
  readonly membershipId: string;
  readonly membershipState: MembershipState;
  readonly authVersion: number;
  readonly requestId: string;
  readonly roleSlugs: readonly string[];
  readonly permissions: ReadonlySet<PermissionCode>;
}

export interface ResourceScope {
  readonly tenantId?: string;
  readonly projectVisibility?: 'PUBLIC' | 'PRIVATE';
  readonly isProjectMember?: boolean;
  readonly resourceOwnerId?: string;
}

export interface PolicyEvaluationResult {
  readonly allowed: boolean;
  readonly reason?: string;
}

const SUSPENDED_ALLOWED_PERMISSIONS: ReadonlySet<PermissionCode> = new Set([
  Permissions.TENANT_READ,
  Permissions.BILLING_READ,
  Permissions.BILLING_MANAGE,
  Permissions.USAGE_READ,
  Permissions.EXPORT_CREATE,
  Permissions.AUDIT_READ,
]);

export function evaluatePermission(
  ctx: RequestTenantContext,
  permission: PermissionCode,
  resource?: ResourceScope,
): PolicyEvaluationResult {
  if (ctx.membershipState !== 'ACTIVE') {
    return { allowed: false, reason: 'Membership is not active' };
  }

  if (ctx.tenantLifecycle === 'DELETED' || ctx.tenantLifecycle === 'DELETION_PENDING') {
    return { allowed: false, reason: 'Tenant is no longer active' };
  }

  if (ctx.tenantLifecycle === 'SUSPENDED' && !SUSPENDED_ALLOWED_PERMISSIONS.has(permission)) {
    return { allowed: false, reason: 'Tenant is suspended' };
  }

  if (resource?.tenantId && resource.tenantId !== ctx.tenantId) {
    return { allowed: false, reason: 'Cross-tenant resource access denied' };
  }

  if (!ctx.permissions.has(permission)) {
    return { allowed: false, reason: `Missing permission: ${permission}` };
  }

  // Private project visibility check: even Admin/Manager cannot read/write a private project
  // unless they are explicitly a project member or Tenant Owner.
  if (resource?.projectVisibility === 'PRIVATE') {
    const isOwner = ctx.roleSlugs.includes(BuiltInRoleSlugs.OWNER);
    if (!isOwner && !resource.isProjectMember) {
      return { allowed: false, reason: 'Private project access requires project membership' };
    }
  }

  if (
    permission === Permissions.COMMENT_UPDATE_OWN &&
    resource?.resourceOwnerId &&
    resource.resourceOwnerId !== ctx.actorId &&
    !ctx.permissions.has(Permissions.COMMENT_MODERATE)
  ) {
    return { allowed: false, reason: 'Can only edit own comments' };
  }

  return { allowed: true };
}

/**
 * Prevents privilege escalation: an actor can only delegate permissions they hold themselves,
 * and non-owners cannot delegate owner-only permissions.
 */
export function canDelegatePermissions(
  ctx: RequestTenantContext,
  requestedPermissions: readonly PermissionCode[],
): PolicyEvaluationResult {
  const isOwner = ctx.roleSlugs.includes(BuiltInRoleSlugs.OWNER);
  for (const perm of requestedPermissions) {
    if (!ctx.permissions.has(perm)) {
      return { allowed: false, reason: `Cannot delegate unheld permission: ${perm}` };
    }
    if (!isOwner && OWNER_ONLY_PERMISSIONS.has(perm)) {
      return { allowed: false, reason: `Only owner can delegate: ${perm}` };
    }
  }
  return { allowed: true };
}

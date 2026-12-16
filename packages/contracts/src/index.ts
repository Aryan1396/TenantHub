export const ErrorCodes = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  SESSION_REVOKED: 'SESSION_REVOKED',
  FORBIDDEN: 'FORBIDDEN',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  TENANT_CONTEXT_REQUIRED: 'TENANT_CONTEXT_REQUIRED',
  TENANT_MISMATCH: 'TENANT_MISMATCH',
  TENANT_SUSPENDED: 'TENANT_SUSPENDED',
  TENANT_DELETED: 'TENANT_DELETED',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  VERSION_CONFLICT: 'VERSION_CONFLICT',
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',
  ENTITLEMENT_REQUIRED: 'ENTITLEMENT_REQUIRED',
  LAST_OWNER_PROTECTED: 'LAST_OWNER_PROTECTED',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  IDEMPOTENCY_IN_FLIGHT: 'IDEMPOTENCY_IN_FLIGHT',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_STATE_TRANSITION: 'INVALID_STATE_TRANSITION',
  RATE_LIMITED: 'RATE_LIMITED',
  DEPENDENCY_UNAVAILABLE: 'DEPENDENCY_UNAVAILABLE',
  BILLING_PROVIDER_ERROR: 'BILLING_PROVIDER_ERROR',
  WEBHOOK_SIGNATURE_INVALID: 'WEBHOOK_SIGNATURE_INVALID',
  UNSAFE_EGRESS_BLOCKED: 'UNSAFE_EGRESS_BLOCKED',
  UNSAFE_FILE_TYPE: 'UNSAFE_FILE_TYPE',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export interface ApiErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    requestId: string;
    details?: Record<string, unknown>;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const TenantLifecycleStates = [
  'PROVISIONING',
  'ACTIVE',
  'SUSPENDED',
  'DELETION_PENDING',
  'DELETED',
] as const;
export type TenantLifecycleState = (typeof TenantLifecycleStates)[number];

export const MembershipStates = ['ACTIVE', 'SUSPENDED', 'REMOVED'] as const;
export type MembershipState = (typeof MembershipStates)[number];

export const InvitationStates = ['PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED'] as const;
export type InvitationState = (typeof InvitationStates)[number];

export const FeatureCodes = {
  PROJECTS_BASIC: 'projects.basic',
  REPORTS_STANDARD: 'reports.standard',
  EXPORTS_CSV: 'exports.csv',
  ROLES_CUSTOM: 'roles.custom',
  INTEGRATIONS_WEBHOOKS: 'integrations.webhooks',
  AUDIT_ADVANCED: 'audit.advanced',
  STORAGE_BYTES: 'storage.bytes',
  SEATS_ACTIVE: 'seats.active',
  PROJECTS_ACTIVE: 'projects.active',
} as const;

export type FeatureCode = (typeof FeatureCodes)[keyof typeof FeatureCodes];

export const QuotaResourceTypes = {
  ACTIVE_SEATS: 'ACTIVE_SEATS',
  ACTIVE_PROJECTS: 'ACTIVE_PROJECTS',
  STORAGE_BYTES: 'STORAGE_BYTES',
} as const;

export type QuotaResourceType = (typeof QuotaResourceTypes)[keyof typeof QuotaResourceTypes];

export const PlanTiers = ['free', 'starter', 'pro', 'enterprise'] as const;
export type PlanTier = (typeof PlanTiers)[number];

export const BillingStatuses = [
  'incomplete',
  'trialing',
  'active',
  'past_due',
  'unpaid',
  'paused',
  'canceled',
] as const;
export type BillingStatus = (typeof BillingStatuses)[number];

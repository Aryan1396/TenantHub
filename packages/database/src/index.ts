import { Prisma, PrismaClient } from '@prisma/client';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertValidUuid(value: string, label = 'UUID'): string {
  if (!UUID_REGEX.test(value)) {
    throw new Error(`Invalid ${label}: expected valid UUID`);
  }
  return value;
}

/**
 * Branded transaction client type for tenant-scoped repositories.
 * Forces repositories to accept an explicit transaction opened via `withTenantContext`.
 */
export type TenantTx = Prisma.TransactionClient & {
  readonly __tenantScopedBrand: unique symbol;
};

export type GlobalTx = Prisma.TransactionClient;

export const TENANT_TABLES = [
  'tenant_settings',
  'tenant_memberships',
  'tenant_roles',
  'tenant_role_permissions',
  'membership_roles',
  'tenant_invitations',
  'teams',
  'team_members',
  'projects',
  'project_members',
  'project_statuses',
  'labels',
  'tasks',
  'task_assignees',
  'task_labels',
  'task_comments',
  'task_activity',
  'upload_intents',
  'attachments',
  'subscriptions',
  'invoices',
  'billing_operations',
  'entitlement_overrides',
  'quota_counters',
  'usage_events',
  'notifications',
  'notification_preferences',
  'export_jobs',
  'import_jobs',
  'integration_keys',
  'webhook_endpoints',
  'webhook_deliveries',
  'tenant_audit_logs',
  'outbox_events',
  'processed_events',
  'idempotency_keys',
] as const;

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  return new PrismaClient({
    datasources: databaseUrl ? { db: { url: databaseUrl } } : undefined,
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

/**
 * Opens a short interactive transaction, sets transaction-local `app.tenant_id`
 * via parameterized `set_config(..., true)`, and executes `fn` with a `TenantTx`.
 * PostgreSQL RLS enforces isolation on every query inside this transaction.
 */
export async function withTenantContext<T>(
  prisma: PrismaClient,
  tenantId: string,
  fn: (tx: TenantTx) => Promise<T>,
  options?: { timeoutMs?: number; maxWaitMs?: number },
): Promise<T> {
  const validTenantId = assertValidUuid(tenantId, 'tenantId');

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.auth_user_id', '', true)`;
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${validTenantId}, true)`;
      return fn(tx as TenantTx);
    },
    {
      timeout: options?.timeoutMs ?? 10000,
      maxWait: options?.maxWaitMs ?? 5000,
    },
  );
}

/**
 * Narrowly scoped transaction for reading an authenticated user's own memberships
 * across tenants (e.g. GET /me/tenants) without bypassing RLS for other users.
 */
export async function withAuthUserContext<T>(
  prisma: PrismaClient,
  userId: string,
  fn: (tx: GlobalTx) => Promise<T>,
): Promise<T> {
  const validUserId = assertValidUuid(userId, 'userId');
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', '', true)`;
    await tx.$executeRaw`SELECT set_config('app.auth_user_id', ${validUserId}, true)`;
    return fn(tx);
  });
}

/**
 * Narrowly scoped transaction for global auth/tenant-directory bootstrap
 * (e.g., login, refresh, creating a new tenant).
 */
export async function withGlobalContext<T>(
  prisma: PrismaClient,
  fn: (tx: GlobalTx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', '', true)`;
    await tx.$executeRaw`SELECT set_config('app.auth_user_id', '', true)`;
    return fn(tx);
  });
}

export * from '@prisma/client';

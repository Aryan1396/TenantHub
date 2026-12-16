# ADR-001: Pooled Multi-Tenancy with PostgreSQL RLS and Composite Foreign Keys

## Status
Accepted

## Context
TenantHub serves independent B2B organizations on a shared deployment. The central risk is cross-tenant data leakage or mutation caused by omitted `WHERE tenant_id = ...` clauses, pooled connection reuse, or cross-tenant foreign key references.

## Decision
1. **Pooled Relational Schema**: Every tenant-owned table includes a non-null `tenant_id UUID` column.
2. **Composite Foreign Keys**: Parent-child relationships use `(tenant_id, id)` composite unique keys and `(tenant_id, parent_id)` composite foreign keys, making cross-tenant associations impossible at the database layer.
3. **Database Role Separation**: Migrations run as `tenanthub_owner`. Runtime `apps/api` and `apps/worker` connect as `tenanthub_app` (`NOSUPERUSER`, `NOBYPASSRLS`, no DDL/TRUNCATE).
4. **Forced Row-Level Security**: All 36 tenant-owned tables enable `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with policies checking `NULLIF(current_setting('app.tenant_id', true), '')::uuid`.
5. **Transaction-Local Context**: `withTenantContext(prisma, tenantId, fn)` opens a short interactive transaction, runs `SELECT set_config('app.tenant_id', $1, true)`, and passes a branded `TenantTx` client to repositories.

## Consequences
- Queries without `app.tenant_id` fail closed (0 rows returned, writes rejected).
- Pooled connections never retain session-level tenant state across requests or rollbacks.
- CI verifies RLS coverage on every table containing `tenant_id` via `pnpm --filter @tenanthub/database verify:rls`.

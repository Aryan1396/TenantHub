# TenantHub Engineering Guidelines (AGENTS.md)

## Architecture & Isolation Invariants
- **Modular Monolith + Worker**: `apps/api` (NestJS), `apps/worker` (BullMQ/Node), `apps/web` (React/Vite).
- **Database Role Separation**: Migrations run as `tenanthub_owner`. Runtime `apps/api` and `apps/worker` MUST connect as `tenanthub_app` (non-superuser, `NOBYPASSRLS`, no DDL/TRUNCATE).
- **PostgreSQL RLS**: Every tenant-owned table has `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with `USING` and `WITH CHECK` policies reading `NULLIF(current_setting('app.tenant_id', true), '')::uuid`.
- **Transaction Scoping**: Tenant repositories MUST accept an explicit Prisma transaction client (`TenantTx`) opened via `withTenantContext(tenantId, fn)`. Never use the root Prisma client inside tenant-scoped operations.
- **Authorization**: One shared permission evaluator in `@tenanthub/authorization`. Every action requires active tenant, active membership, RBAC grant, resource policy (e.g., private project membership), and plan entitlement.

## Coding Conventions
- TypeScript `strict: true`; avoid `any`.
- Never trust client-supplied `tenantId`, `userId`, prices, or file sizes.
- Validate all inputs with Zod or class-validator DTOs; allowlist update fields.
- Keep shared packages (`packages/*`) free of NestJS controller imports or circular dependencies.
- Never claim tests pass without running them after the final edit.

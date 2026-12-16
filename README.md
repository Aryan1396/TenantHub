# TenantHub — Multi-Tenant B2B SaaS Workspace Platform

TenantHub is a multi-tenant B2B team and project management SaaS platform built as a TypeScript monorepo (`apps/web`, `apps/api`, `apps/worker`, and `packages/*`). Its primary engineering focus is **strict tenant isolation across every layer**—database, API, cache, worker jobs, and frontend state.

## Architecture Highlights
- **Database-Backed Isolation**: PostgreSQL `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on all 36 tenant-owned tables, combined with composite `(tenant_id, id)` foreign keys.
- **Role Separation**: Migrations run as `tenanthub_owner`; runtime `apps/api` and `apps/worker` connect as `tenanthub_app` (`NOSUPERUSER`, `NOBYPASSRLS`, no DDL/TRUNCATE).
- **Transaction-Local Context**: `withTenantContext(prisma, tenantId, fn)` sets `app.tenant_id` transaction-locally (`set_config(..., true)`) so pooled connections never leak tenant state.
- **RBAC & Private Scopes**: Shared permission evaluator (`@tenanthub/authorization`) with 40+ typed permissions, anti-escalation role delegation, last-owner protection, and private project visibility.
- **Concurrency-Safe Quotas**: `SELECT ... FOR UPDATE` row locking on `quota_counters` prevents concurrent seat/project/storage overages.
- **Billing & Durable Webhooks**: `MockBillingProvider` (runnable offline with zero external keys), idempotent checkout, and HMAC-verified `webhook_inbox_events` with quarantine for unknown customers.
- **Async Worker & Outbox**: Transactional `outbox_events` claimed via `FOR UPDATE SKIP LOCKED`, dispatched to BullMQ with consumer idempotency (`processed_events`).

## Quick Start (Local Docker)
1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL, Redis, MinIO, and Mailpit:
   ```bash
   docker compose up -d
   ```
3. Install dependencies, push schema, apply RLS policies, verify RLS, and seed demo data:
   ```bash
   pnpm install
   pnpm --filter @tenanthub/database generate
   DATABASE_URL=$DATABASE_OWNER_URL pnpm --filter @tenanthub/database exec prisma db push
   psql "$DATABASE_OWNER_URL" -f packages/database/src/rls.sql
   pnpm --filter @tenanthub/database verify:rls
   pnpm --filter @tenanthub/database seed
   ```
4. Start API, Worker, and Web:
   ```bash
   pnpm dev
   ```
   - Web UI: `http://localhost:5173`
   - API Swagger Docs: `http://localhost:4000/api/docs`
   - Mailpit UI: `http://localhost:8025`

## Demo Seed Accounts
Password for all demo accounts: `DemoPassword123!`
- `alice@tenanthub.local` — Owner of **Acme Engineering**, Member of **Northstar Design**
- `bob@tenanthub.local` — Admin of **Acme Engineering**, Owner of **Northstar Design**
- `charlie@tenanthub.local` — Guest of **Acme Engineering**, Owner of **Cobalt Ventures**
- `platform@tenanthub.local` — Platform Administrator (`/platform`)

## Verification & Tests
- Unit tests (`@tenanthub/authorization`): `pnpm --filter @tenanthub/authorization test`
- Tenant isolation & 100-way quota race integration tests (requires running PostgreSQL as `tenanthub_app`):
  ```bash
  pnpm test:integration
  ```
- Load test (k6):
  ```bash
  k6 run scripts/load-k6.js
  ```

## Known Limitations (Current Milestone)
- Live Stripe sandbox integration requires setting `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`; `MockBillingProvider` is active by default.
- Integration/DB tests (`tests/tenant-isolation/*`, `tests/concurrency/*`) require a running PostgreSQL instance (via Docker Compose) and were not executed in this environment because Docker Desktop daemon was not running.

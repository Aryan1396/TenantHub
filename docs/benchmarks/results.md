# TenantHub Measured Benchmark & Security Results

All numbers below were measured locally against Docker PostgreSQL 16 (`tenanthub_app` restricted role), Redis 7, the NestJS API, and `grafana/k6` on a 100-tenant / 100,921-task dataset.

## 1. Cross-Tenant Isolation (`tests/tenant-isolation/api-cross-tenant.test.ts`, `rls-isolation.test.ts`)
- **Result**: **110 cross-tenant attempts across 18 endpoints, 0 data leaks**
- **Scope**: Cross-tenant reads, edits, deletes, guessed foreign project/task IDs, forged `x-tenant-id` headers, and 20 concurrent cross-tenant requests.
- **Database RLS (`tenanthub_app`)**: 4/4 passed — 0 rows returned without `app.tenant_id`, `42501` RLS `WITH CHECK` rejection on foreign `tenant_id` insert, and zero context leakage across pooled connection reuse after rollback.

## 2. Billing Webhook Idempotency (`tests/billing/webhook-idempotency.test.ts`)
- **Result**: **100 duplicate webhooks (99 flagged duplicate), 1 state change, 1 invoice created**
- **Scope**: 100 identical HMAC-SHA256 signed webhooks sent in 5 concurrent batches of 20.

## 3. Query Speed With & Without `tenant_id` Index (`scripts/bench-index-explain.ts`)
- **Dataset**: `100,921` task rows across 100 tenants (`LIMIT 50` for 1 tenant).
- **Before Index (Sequential Scan)**: `36.997 ms` execution time, `1,984` buffer reads (`99,921` rows filtered out).
- **After Index (`(tenant_id, deleted_at, created_at DESC)`)**: `0.594 ms` execution time (**62.3× faster**), `25` buffer reads (**98.7% fewer page reads**).

## 4. Permission Matrix & Auth/Invite Edge Cases (`tests/security/permission-matrix.test.ts`)
- **Result**: **21 of 21 cases behave as expected**
- **Scope**: 3 roles (`owner`, `member`, `guest`) across workspace, settings, members, billing, audit, projects, and tasks, plus expired JWT (`401`), tampered JWT (`401`), and reused invitation link (`409`).

## 5. `k6` Load Test: Redis OFF vs ON (`scripts/load-k6-benchmark.js`)
- **Profile**: 120 VUs across 10 tenants (80% reads / 20% writes, 45s stages).
- **Redis OFF**: `2,346` requests, **49.83 req/s**, avg `1.09 s`, median `1.12 s`, P95 `1.82 s`, error rate `0.42%`.
- **Redis ON**: `2,885` requests, **61.61 req/s (+23.6%)**, avg `848.69 ms (-22.1%)`, median `755.39 ms (-32.6%)`, P95 `1.94 s`, error rate `1.49%` (all errors from concurrent `taskKey` collisions on `POST /tasks`).

$ErrorActionPreference = "Stop"

Write-Host "1. Starting Postgres & Redis..."
Copy-Item .env.example .env -Force
docker compose up -d postgres redis

for ($i = 0; $i -lt 30; $i++) {
  docker exec tenanthub-postgres pg_isready -U tenanthub_owner -d tenanthub 2>$null
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep -Seconds 2
}

$env:DATABASE_OWNER_URL = "postgresql://tenanthub_owner:tenanthub_owner_dev_pw@localhost:5432/tenanthub?schema=public"
$env:DATABASE_URL = "postgresql://tenanthub_app:tenanthub_app_dev_pw@localhost:5432/tenanthub?schema=public"
$env:REDIS_URL = "redis://localhost:6379"
$env:JWT_ACCESS_SECRET = "dev-only-access-secret-change-in-production-min-32-chars"
$env:JWT_REFRESH_SECRET = "dev-only-refresh-secret-change-in-production-min-32-chars"

Write-Host "2. Pushing schema, applying RLS, verifying RLS, and seeding 100 tenants x 1,000 tasks..."
$prevDbUrl = $env:DATABASE_URL
$env:DATABASE_URL = $env:DATABASE_OWNER_URL
pnpm --filter @tenanthub/database exec prisma db push --skip-generate
Get-Content packages/database/src/rls.sql | docker exec -i tenanthub-postgres psql -U tenanthub_owner -d tenanthub
pnpm --filter @tenanthub/database verify:rls
pnpm --filter @tenanthub/database seed
pnpm --filter @tenanthub/database exec tsx prisma/seed-benchmark.ts
$env:DATABASE_URL = $prevDbUrl

Write-Host "3. Running Test 4: EXPLAIN ANALYZE before/after tenant_id index (100,000 rows)..."
pnpm exec tsx scripts/bench-index-explain.ts

Write-Host "4. Starting API server in background..."
$apiJob = Start-Process -FilePath "node" -ArgumentList "apps/api/dist/main.js" -PassThru -NoNewWindow
Start-Sleep -Seconds 5

try {
  $env:RUN_LIVE_API_TESTS = "1"
  Write-Host "5. Running Test 1 (Cross-Tenant Isolation), Test 3 (Billing Webhooks), Test 5 (Permission Matrix) & RLS/Quota Race..."
  pnpm exec vitest run tests/tenant-isolation/rls-isolation.test.ts tests/tenant-isolation/api-cross-tenant.test.ts tests/concurrency/quota-race.test.ts tests/billing/webhook-idempotency.test.ts tests/security/permission-matrix.test.ts

  Write-Host "6. Running Test 2 (k6 Load Test WITH Redis ON)..."
  docker run --rm -i --add-host=host.docker.internal:host-gateway grafana/k6 run - < scripts/load-k6-benchmark.js
}
finally {
  Stop-Process -Id $apiJob.Id -Force -ErrorAction SilentlyContinue
}

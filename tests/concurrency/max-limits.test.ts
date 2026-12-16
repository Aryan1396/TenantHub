import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, withTenantContext } from '@tenanthub/database';

const API_URL = process.env.API_URL ?? 'http://localhost:4000/api/v1';
const RUN_LIVE = Boolean(process.env.RUN_LIVE_API_TESTS);

async function login(email: string, password = 'DemoPassword123!') {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json()) as { tokens?: { accessToken: string } };
  return { status: res.status, token: data.tokens?.accessToken ?? '' };
}

describe.skipIf(!RUN_LIVE)('Max Limits: Quotas, File Size, and Rate Limiting', () => {
  const prisma = createPrismaClient(process.env.DATABASE_OWNER_URL);
  let tenantId = '';
  let projectId = '';
  let ownerToken = '';

  beforeAll(async () => {
    const tenant = await prisma.tenant.findUnique({ where: { slug: 'cobalt-ventures' } });
    tenantId = tenant!.id;

    // Ensure Cobalt Ventures is on Free plan (maxSeats=5, maxProjects=3, maxStorageMb=250)
    await withTenantContext(prisma, tenantId, async (tx) => {
      const p = await tx.project.findFirst({ where: { tenantId } });
      projectId = p!.id;

      // Reset STORAGE_BYTES to 250 MB - 1024 bytes (1 KB remaining)
      const nearLimit = BigInt(250 * 1024 * 1024 - 1024);
      await tx.quotaCounter.update({
        where: { tenantId_resourceType: { tenantId, resourceType: 'STORAGE_BYTES' } },
        data: { usedValue: nearLimit },
      });
    });

    const auth = await login('charlie@tenanthub.local');
    ownerToken = auth.token;
  });

  afterAll(async () => {
    await withTenantContext(prisma, tenantId, async (tx) => {
      await tx.quotaCounter.update({
        where: { tenantId_resourceType: { tenantId, resourceType: 'STORAGE_BYTES' } },
        data: { usedValue: 0n },
      });
    });
    await prisma.$disconnect();
  });

  it('enforces STORAGE_BYTES max limit (250 MB) under concurrent upload intents', async () => {
    // 10 concurrent 1 KB upload intents when only 1 KB remains -> exactly 1 succeeds, 9 return 409 QUOTA_EXCEEDED
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        fetch(`${API_URL}/tenants/${tenantId}/files/upload-intents`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ownerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            projectId,
            fileName: `limit-${i}-${randomUUID().slice(0, 6)}.txt`,
            mimeType: 'text/plain',
            sizeBytes: 1024,
          }),
        }).then((r) => r.status),
      ),
    );

    const succeeded = results.filter((s) => s === 201);
    const rejected = results.filter((s) => s === 409);
    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    console.log(
      `[MAX LIMIT STORAGE] 10 concurrent 1KB uploads with 1KB remaining: ${succeeded.length} succeeded, ${rejected.length} rejected (409)`,
    );
  });

  it('rejects single file upload exceeding 50 MB max file size limit', async () => {
    const res = await fetch(`${API_URL}/tenants/${tenantId}/files/upload-intents`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        projectId,
        fileName: 'oversize.bin',
        mimeType: 'application/octet-stream',
        sizeBytes: 50 * 1024 * 1024 + 1,
      }),
    });
    expect(res.status).toBe(400);
    console.log(`[MAX LIMIT FILE SIZE] 50MB + 1B upload rejected with HTTP ${res.status}`);
  });

  it('enforces Redis login rate limit (10 attempts / 60s -> 11th returns 429)', async () => {
    const targetEmail = `ratelimit-${Date.now()}@tenanthub.local`;
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, password: 'WrongPassword!' }),
      });
      statuses.push(res.status);
    }

    const unauthorizedCount = statuses.filter((s) => s === 401).length;
    const rateLimitedCount = statuses.filter((s) => s === 429).length;
    expect(unauthorizedCount).toBe(10);
    expect(rateLimitedCount).toBe(2);
    console.log(
      `[MAX LIMIT RATE LIMIT] 12 rapid login attempts: ${unauthorizedCount} x 401, ${rateLimitedCount} x 429 RATE_LIMITED`,
    );
  });
});

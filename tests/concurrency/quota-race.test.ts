import { randomUUID } from 'node:crypto';
import { describe, expect, it, afterAll, beforeAll } from 'vitest';
import { createPrismaClient, withTenantContext } from '@tenanthub/database';

const RUN_DB_TESTS = Boolean(process.env.DATABASE_URL);

describe.skipIf(!RUN_DB_TESTS)('Concurrency-Safe Quota Enforcement (100-way race)', () => {
  const prisma = createPrismaClient(process.env.DATABASE_URL);
  let cobaltTenantId = '';
  let ownerUserId = '';

  beforeAll(async () => {
    const tenant = await prisma.tenant.findUnique({ where: { slug: 'cobalt-ventures' } });
    cobaltTenantId = tenant!.id;
    const owner = await prisma.user.findUnique({ where: { email: 'charlie@tenanthub.local' } });
    ownerUserId = owner!.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('allows exactly 1 project creation when 100 concurrent requests race for the final slot', async () => {
    // Cobalt Ventures is on Free plan (maxProjects = 3) and has 1 seeded project (DEAL).
    // Set quota_counters to 2 so exactly 1 slot remains.
    await withTenantContext(prisma, cobaltTenantId, async (tx) => {
      await tx.quotaCounter.update({
        where: {
          tenantId_resourceType: { tenantId: cobaltTenantId, resourceType: 'ACTIVE_PROJECTS' },
        },
        data: { usedValue: 2n },
      });
    });

    const attempts = Array.from({ length: 100 }, (_, i) =>
      withTenantContext(prisma, cobaltTenantId, async (tx) => {
        const rows = await tx.$queryRaw<Array<{ used_value: bigint }>>`
          SELECT used_value FROM quota_counters
          WHERE tenant_id = ${cobaltTenantId}::uuid AND resource_type = 'ACTIVE_PROJECTS'::"QuotaResourceType"
          FOR UPDATE
        `;
        const used = Number(rows[0]!.used_value);
        if (used >= 3) {
          throw new Error('QUOTA_EXCEEDED');
        }
        await tx.quotaCounter.update({
          where: {
            tenantId_resourceType: { tenantId: cobaltTenantId, resourceType: 'ACTIVE_PROJECTS' },
          },
          data: { usedValue: BigInt(used + 1) },
        });
        return tx.project.create({
          data: {
            tenantId: cobaltTenantId,
            key: `RACE${i}`,
            name: `Race Project ${i}`,
            createdById: ownerUserId,
          },
        });
      }),
    );

    const results = await Promise.allSettled(attempts);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(99);
  });
});

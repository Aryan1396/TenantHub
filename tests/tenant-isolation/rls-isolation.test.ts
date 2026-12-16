import { describe, expect, it, afterAll, beforeAll } from 'vitest';
import { createPrismaClient, withGlobalContext, withTenantContext } from '@tenanthub/database';

const RUN_DB_TESTS = Boolean(process.env.DATABASE_URL);

describe.skipIf(!RUN_DB_TESTS)('PostgreSQL RLS Tenant Isolation (as tenanthub_app)', () => {
  const prisma = createPrismaClient(process.env.DATABASE_URL);
  let tenantAId = '';
  let tenantBId = '';

  beforeAll(async () => {
    const tenants = await prisma.tenant.findMany({
      where: { slug: { in: ['acme-engineering', 'northstar-design'] } },
    });
    tenantAId = tenants.find((t) => t.slug === 'acme-engineering')!.id;
    tenantBId = tenants.find((t) => t.slug === 'northstar-design')!.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns zero tenant rows when app.tenant_id is not set', async () => {
    const projects = await withGlobalContext(prisma, (tx) => tx.project.findMany());
    expect(projects).toHaveLength(0);
  });

  it('isolates queries even when repository deliberately omits tenant_id filter', async () => {
    const projectsA = await withTenantContext(prisma, tenantAId, (tx) => tx.project.findMany());
    const projectsB = await withTenantContext(prisma, tenantBId, (tx) => tx.project.findMany());

    expect(projectsA.length).toBeGreaterThan(0);
    expect(projectsB.length).toBeGreaterThan(0);
    expect(projectsA.every((p) => p.tenantId === tenantAId)).toBe(true);
    expect(projectsB.every((p) => p.tenantId === tenantBId)).toBe(true);
  });

  it('blocks INSERT with foreign tenant_id via RLS WITH CHECK', async () => {
    await expect(
      withTenantContext(prisma, tenantAId, (tx) =>
        tx.team.create({
          data: {
            tenantId: tenantBId, // Foreign tenant_id!
            name: 'Cross-Tenant Injection Team',
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it('does not leak tenant context across pooled connection reuse after rollback', async () => {
    // 1. Trigger a rollback inside Tenant A context
    await expect(
      withTenantContext(prisma, tenantAId, async (tx) => {
        await tx.team.create({ data: { tenantId: tenantAId, name: 'Rollback Team' } });
        throw new Error('Simulated transaction failure');
      }),
    ).rejects.toThrow('Simulated transaction failure');

    // 2. Subsequent global context on the same pool must see 0 projects
    const leaked = await withGlobalContext(prisma, (tx) => tx.project.findMany());
    expect(leaked).toHaveLength(0);
  });
});

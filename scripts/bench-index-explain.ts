import { createPrismaClient } from '../packages/database/src/index.js';

async function runExplain(prisma: ReturnType<typeof createPrismaClient>, tenantId: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(
    `EXPLAIN (ANALYZE, BUFFERS)
     SELECT id, key, title, priority, created_at
     FROM tasks
     WHERE tenant_id = $1::uuid AND deleted_at IS NULL
     ORDER BY created_at DESC
     LIMIT 50`,
    tenantId,
  );
  return rows.map((r) => r['QUERY PLAN']).join('\n');
}

async function main() {
  const ownerUrl = process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL;
  const prisma = createPrismaClient(ownerUrl);

  try {
    const tenant = await prisma.tenant.findUnique({ where: { slug: 'bench-tenant-050' } });
    if (!tenant) throw new Error('Run seed-benchmark.ts first');

    const totalTasks = await prisma.task.count();
    console.log(`Total rows in tasks table: ${totalTasks}`);

    // 1. Drop tenant_id indexes on tasks to measure sequential scan (before index)
    await prisma.$executeRawUnsafe(`DROP INDEX IF EXISTS tasks_tenant_id_project_id_status_id_position_idx`);
    await prisma.$executeRawUnsafe(`DROP INDEX IF EXISTS tasks_tenant_id_deleted_at_idx`);
    await prisma.$executeRawUnsafe(`DROP INDEX IF EXISTS tasks_tenant_id_key_key`);
    await prisma.$executeRawUnsafe(`DROP INDEX IF EXISTS tasks_tenant_id_id_key`);
    await prisma.$executeRawUnsafe(`ANALYZE tasks`);

    console.log('\n--- BEFORE INDEX (Sequential Scan) ---');
    const beforePlan = await runExplain(prisma, tenant.id);
    console.log(beforePlan);

    // 2. Recreate composite index on (tenant_id, deleted_at, created_at DESC) and original indexes
    await prisma.$executeRawUnsafe(
      `CREATE INDEX tasks_tenant_id_deleted_at_created_at_idx ON tasks (tenant_id, deleted_at, created_at DESC)`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX tasks_tenant_id_id_key ON tasks (tenant_id, id)`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX tasks_tenant_id_key_key ON tasks (tenant_id, key)`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX tasks_tenant_id_project_id_status_id_position_idx ON tasks (tenant_id, project_id, status_id, position)`,
    );
    await prisma.$executeRawUnsafe(`CREATE INDEX tasks_tenant_id_deleted_at_idx ON tasks (tenant_id, deleted_at)`);
    await prisma.$executeRawUnsafe(`ANALYZE tasks`);

    console.log('\n--- AFTER INDEX (Index Scan) ---');
    const afterPlan = await runExplain(prisma, tenant.id);
    console.log(afterPlan);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

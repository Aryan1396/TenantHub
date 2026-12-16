import { createPrismaClient } from '../packages/database/src/index.js';

async function main() {
  const ownerUrl = process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL;
  const prisma = createPrismaClient(ownerUrl);

  try {
    const tenant = await prisma.tenant.findUnique({ where: { slug: 'bench-tenant-050' } });
    if (!tenant) throw new Error('Run seed-benchmark.ts first');

    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `CREATE TEMP TABLE tasks_bench AS SELECT id, tenant_id, project_id, status_id, key, title, priority, deleted_at, created_at FROM tasks`,
      );
      await tx.$executeRawUnsafe(`ANALYZE tasks_bench`);

      const countRes = await tx.$queryRawUnsafe<Array<{ cnt: bigint }>>(
        `SELECT COUNT(*) AS cnt FROM tasks_bench`,
      );
      console.log(`Total rows in tasks_bench: ${countRes[0]!.cnt}`);

      const beforeRows = await tx.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(
        `EXPLAIN (ANALYZE, BUFFERS)
         SELECT id, key, title, priority, created_at
         FROM tasks_bench
         WHERE tenant_id = $1::uuid AND deleted_at IS NULL
         ORDER BY created_at DESC
         LIMIT 50`,
        tenant.id,
      );
      console.log('\n--- BEFORE INDEX (Sequential Scan on 100k+ rows) ---');
      console.log(beforeRows.map((r) => r['QUERY PLAN']).join('\n'));

      await tx.$executeRawUnsafe(
        `CREATE INDEX tasks_bench_tenant_idx ON tasks_bench (tenant_id, deleted_at, created_at DESC)`,
      );
      await tx.$executeRawUnsafe(`ANALYZE tasks_bench`);

      const afterRows = await tx.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(
        `EXPLAIN (ANALYZE, BUFFERS)
         SELECT id, key, title, priority, created_at
         FROM tasks_bench
         WHERE tenant_id = $1::uuid AND deleted_at IS NULL
         ORDER BY created_at DESC
         LIMIT 50`,
        tenant.id,
      );
      console.log('\n--- AFTER INDEX (Index Scan on tenant_id) ---');
      console.log(afterRows.map((r) => r['QUERY PLAN']).join('\n'));
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

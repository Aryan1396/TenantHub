import { createPrismaClient, TENANT_TABLES } from './index.js';

/**
 * CI & migration verification script:
 * Ensures every table with a `tenant_id` column in public schema has:
 * 1. relrowsecurity = true (ENABLE ROW LEVEL SECURITY)
 * 2. relforcerowsecurity = true (FORCE ROW LEVEL SECURITY)
 * 3. At least one policy with both qual (USING) and with_check (WITH CHECK)
 */
async function main() {
  const url = process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL;
  const prisma = createPrismaClient(url);

  try {
    const tablesWithTenantId = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND column_name = 'tenant_id'
      ORDER BY table_name
    `;

    const rlsStatus = await prisma.$queryRaw<
      Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>
    >`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
    `;

    const policies = await prisma.$queryRaw<
      Array<{ tablename: string; policyname: string; qual: string | null; with_check: string | null }>
    >`
      SELECT tablename, policyname, qual, with_check
      FROM pg_policies
      WHERE schemaname = 'public'
    `;

    const rlsMap = new Map(rlsStatus.map((r) => [r.relname, r]));
    const policyMap = new Map<string, typeof policies>();
    for (const p of policies) {
      const list = policyMap.get(p.tablename) ?? [];
      list.push(p);
      policyMap.set(p.tablename, list);
    }

    const CONTROL_PLANE_TABLES = new Set([
      'provider_customer_mappings',
      'support_access_grants',
    ]);

    const errors: string[] = [];
    for (const { table_name } of tablesWithTenantId) {
      if (CONTROL_PLANE_TABLES.has(table_name)) continue;
      if (!TENANT_TABLES.includes(table_name as (typeof TENANT_TABLES)[number])) {
        errors.push(`Table ${table_name} has tenant_id but is missing from TENANT_TABLES constant`);
      }
      const status = rlsMap.get(table_name);
      if (!status?.relrowsecurity) {
        errors.push(`Table ${table_name} does not have ENABLE ROW LEVEL SECURITY`);
      }
      if (!status?.relforcerowsecurity) {
        errors.push(`Table ${table_name} does not have FORCE ROW LEVEL SECURITY`);
      }
      const tblPolicies = policyMap.get(table_name) ?? [];
      const hasFullPolicy = tblPolicies.some((p) => p.qual && p.with_check);
      if (!hasFullPolicy) {
        errors.push(`Table ${table_name} lacks a policy with both USING and WITH CHECK`);
      }
    }

    if (errors.length > 0) {
      console.error('RLS Verification Failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
      process.exit(1);
    }

    console.log(`RLS verification passed for ${tablesWithTenantId.length} tenant-owned tables.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

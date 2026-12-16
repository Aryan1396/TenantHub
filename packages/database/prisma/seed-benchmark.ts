import { hash } from '@node-rs/argon2';
import {
  BUILT_IN_ROLE_PERMISSIONS,
  BuiltInRoleSlugs,
  type BuiltInRoleSlug,
} from '@tenanthub/authorization';
import { createPrismaClient, withTenantContext } from '../src/index.js';

const BENCH_PASSWORD = 'DemoPassword123!';
const TENANT_COUNT = 100;
const TASKS_PER_TENANT = 1000;

async function main() {
  const url = process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL;
  const prisma = createPrismaClient(url);

  try {
    console.log(`Seeding ${TENANT_COUNT} benchmark tenants with ${TASKS_PER_TENANT} tasks each...`);
    const passwordHash = await hash(BENCH_PASSWORD);

    const proPlan = await prisma.plan.findUnique({
      where: { code: 'pro' },
      include: { versions: { where: { isActive: true }, take: 1 } },
    });
    const planVersionId = proPlan?.versions[0]?.id;
    if (!planVersionId) {
      throw new Error('Run base seed first (pnpm --filter @tenanthub/database seed)');
    }

    for (let t = 1; t <= TENANT_COUNT; t++) {
      const pad = String(t).padStart(3, '0');
      const slug = `bench-tenant-${pad}`;
      const existing = await prisma.tenant.findUnique({ where: { slug } });
      if (existing) continue;

      const tenant = await prisma.tenant.create({
        data: {
          slug,
          name: `Benchmark Org ${pad}`,
          lifecycle: 'ACTIVE',
          onboardingComplete: true,
        },
      });

      const ownerEmail = `bench-owner-${pad}@tenanthub.local`;
      const memberEmail = `bench-member-${pad}@tenanthub.local`;
      const guestEmail = `bench-guest-${pad}@tenanthub.local`;

      const [owner, member, guest] = await Promise.all([
        prisma.user.upsert({
          where: { email: ownerEmail },
          update: {},
          create: { email: ownerEmail, name: `Bench Owner ${pad}`, passwordHash, emailVerified: true },
        }),
        prisma.user.upsert({
          where: { email: memberEmail },
          update: {},
          create: { email: memberEmail, name: `Bench Member ${pad}`, passwordHash, emailVerified: true },
        }),
        prisma.user.upsert({
          where: { email: guestEmail },
          update: {},
          create: { email: guestEmail, name: `Bench Guest ${pad}`, passwordHash, emailVerified: true },
        }),
      ]);

      await withTenantContext(prisma, tenant.id, async (tx) => {
        await tx.tenantSettings.create({ data: { tenantId: tenant.id } });
        const now = new Date();
        await tx.subscription.create({
          data: {
            tenantId: tenant.id,
            planVersionId,
            provider: 'mock',
            providerSubscriptionId: `mock_sub_${slug}`,
            status: 'active',
            cadence: 'monthly',
            currentPeriodStart: now,
            currentPeriodEnd: new Date(now.getTime() + 30 * 86400 * 1000),
          },
        });

        const roleMap = new Map<BuiltInRoleSlug, string>();
        for (const [rSlug, perms] of Object.entries(BUILT_IN_ROLE_PERMISSIONS) as Array<
          [BuiltInRoleSlug, readonly string[]]
        >) {
          const role = await tx.tenantRole.create({
            data: { tenantId: tenant.id, slug: rSlug, name: rSlug, isBuiltIn: true },
          });
          roleMap.set(rSlug, role.id);
          await tx.tenantRolePermission.createMany({
            data: perms.map((permission) => ({ tenantId: tenant.id, roleId: role.id, permission })),
          });
        }

        const usersToAdd = [
          { userId: owner.id, role: BuiltInRoleSlugs.OWNER },
          { userId: member.id, role: BuiltInRoleSlugs.MEMBER },
          { userId: guest.id, role: BuiltInRoleSlugs.GUEST },
        ];
        let ownerMembershipId = '';
        for (const u of usersToAdd) {
          const m = await tx.tenantMembership.create({
            data: { tenantId: tenant.id, userId: u.userId, state: 'ACTIVE' },
          });
          if (u.role === BuiltInRoleSlugs.OWNER) ownerMembershipId = m.id;
          await tx.membershipRole.create({
            data: { tenantId: tenant.id, membershipId: m.id, roleId: roleMap.get(u.role)! },
          });
        }

        const project = await tx.project.create({
          data: {
            tenantId: tenant.id,
            key: 'BENCH',
            name: `Benchmark Project ${pad}`,
            visibility: 'PUBLIC',
            createdById: owner.id,
          },
        });

        await tx.projectMember.create({
          data: {
            tenantId: tenant.id,
            projectId: project.id,
            membershipId: ownerMembershipId,
            canManage: true,
          },
        });

        const status = await tx.projectStatus.create({
          data: {
            tenantId: tenant.id,
            projectId: project.id,
            name: 'In Progress',
            position: 0,
            isDone: false,
          },
        });

        // Bulk insert 1,000 tasks for this tenant
        const taskRows = Array.from({ length: TASKS_PER_TENANT }, (_, i) => ({
          tenantId: tenant.id,
          projectId: project.id,
          statusId: status.id,
          key: `BENCH-${i + 1}`,
          title: `Benchmark task ${i + 1} for tenant ${pad}`,
          priority: 'MEDIUM' as const,
          position: (i + 1) * 100,
          reporterId: owner.id,
        }));
        await tx.task.createMany({ data: taskRows });

        await tx.quotaCounter.createMany({
          data: [
            { tenantId: tenant.id, resourceType: 'ACTIVE_SEATS', usedValue: 3n },
            { tenantId: tenant.id, resourceType: 'ACTIVE_PROJECTS', usedValue: 1n },
            { tenantId: tenant.id, resourceType: 'STORAGE_BYTES', usedValue: 0n },
          ],
        });
      });

      if (t % 20 === 0) {
        console.log(`Seeded ${t}/${TENANT_COUNT} tenants (${t * TASKS_PER_TENANT} tasks)...`);
      }
    }

    console.log('Benchmark seeding complete.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

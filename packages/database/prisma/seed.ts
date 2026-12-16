import { hash } from '@node-rs/argon2';
import {
  BUILT_IN_ROLE_PERMISSIONS,
  BuiltInRoleSlugs,
  type BuiltInRoleSlug,
} from '@tenanthub/authorization';
import { FeatureCodes } from '@tenanthub/contracts';
import { createPrismaClient, withTenantContext } from '../src/index.js';

const DEMO_PASSWORD = 'DemoPassword123!';

const PLAN_DEFINITIONS = [
  {
    code: 'free',
    name: 'Free',
    description: 'Core boards and tasks for small teams',
    sortOrder: 1,
    maxSeats: 5,
    maxProjects: 3,
    maxStorageMb: 250,
    monthlyMinor: 0,
    annualMinor: 0,
    features: [FeatureCodes.PROJECTS_BASIC],
  },
  {
    code: 'starter',
    name: 'Starter',
    description: 'Reports and CSV exports for growing teams',
    sortOrder: 2,
    maxSeats: 20,
    maxProjects: 25,
    maxStorageMb: 5120,
    monthlyMinor: 2900,
    annualMinor: 29000,
    features: [
      FeatureCodes.PROJECTS_BASIC,
      FeatureCodes.REPORTS_STANDARD,
      FeatureCodes.EXPORTS_CSV,
    ],
  },
  {
    code: 'pro',
    name: 'Pro',
    description: 'Custom roles, webhooks, and advanced audit logs',
    sortOrder: 3,
    maxSeats: 100,
    maxProjects: 200,
    maxStorageMb: 25600,
    monthlyMinor: 7900,
    annualMinor: 79000,
    features: [
      FeatureCodes.PROJECTS_BASIC,
      FeatureCodes.REPORTS_STANDARD,
      FeatureCodes.EXPORTS_CSV,
      FeatureCodes.ROLES_CUSTOM,
      FeatureCodes.INTEGRATIONS_WEBHOOKS,
      FeatureCodes.AUDIT_ADVANCED,
    ],
  },
  {
    code: 'enterprise',
    name: 'Enterprise',
    description: 'Configured enterprise controls and high limits',
    sortOrder: 4,
    maxSeats: 1000,
    maxProjects: 2000,
    maxStorageMb: 256000,
    monthlyMinor: 24900,
    annualMinor: 249000,
    features: [
      FeatureCodes.PROJECTS_BASIC,
      FeatureCodes.REPORTS_STANDARD,
      FeatureCodes.EXPORTS_CSV,
      FeatureCodes.ROLES_CUSTOM,
      FeatureCodes.INTEGRATIONS_WEBHOOKS,
      FeatureCodes.AUDIT_ADVANCED,
    ],
  },
] as const;

async function main() {
  const url = process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL;
  const prisma = createPrismaClient(url);

  try {
    const passwordHash = await hash(DEMO_PASSWORD);

    // 1. Seed Plans, Versions, Prices, and Entitlements
    const planVersionMap = new Map<string, string>();
    for (const def of PLAN_DEFINITIONS) {
      const plan = await prisma.plan.upsert({
        where: { code: def.code },
        update: { name: def.name, description: def.description, sortOrder: def.sortOrder },
        create: {
          code: def.code,
          name: def.name,
          description: def.description,
          sortOrder: def.sortOrder,
        },
      });

      const version = await prisma.planVersion.upsert({
        where: { planId_version: { planId: plan.id, version: 1 } },
        update: {
          maxSeats: def.maxSeats,
          maxProjects: def.maxProjects,
          maxStorageMb: def.maxStorageMb,
        },
        create: {
          planId: plan.id,
          version: 1,
          maxSeats: def.maxSeats,
          maxProjects: def.maxProjects,
          maxStorageMb: def.maxStorageMb,
        },
      });

      planVersionMap.set(def.code, version.id);

      await prisma.planPrice.upsert({
        where: {
          planVersionId_cadence_provider: {
            planVersionId: version.id,
            cadence: 'monthly',
            provider: 'mock',
          },
        },
        update: { amountMinor: def.monthlyMinor },
        create: {
          planVersionId: version.id,
          cadence: 'monthly',
          currency: 'usd',
          amountMinor: def.monthlyMinor,
          provider: 'mock',
          providerPriceId: `mock_price_${def.code}_monthly`,
        },
      });

      await prisma.planPrice.upsert({
        where: {
          planVersionId_cadence_provider: {
            planVersionId: version.id,
            cadence: 'annual',
            provider: 'mock',
          },
        },
        update: { amountMinor: def.annualMinor },
        create: {
          planVersionId: version.id,
          cadence: 'annual',
          currency: 'usd',
          amountMinor: def.annualMinor,
          provider: 'mock',
          providerPriceId: `mock_price_${def.code}_annual`,
        },
      });

      for (const featureCode of def.features) {
        await prisma.planEntitlement.upsert({
          where: {
            planVersionId_featureCode: {
              planVersionId: version.id,
              featureCode,
            },
          },
          update: { enabled: true },
          create: {
            planVersionId: version.id,
            featureCode,
            enabled: true,
          },
        });
      }
    }

    // 2. Seed Demo Users
    const demoUsers = [
      { email: 'alice@tenanthub.local', name: 'Alice Vance (Demo)', isPlatformAdmin: false },
      { email: 'bob@tenanthub.local', name: 'Bob Mercer (Demo)', isPlatformAdmin: false },
      { email: 'charlie@tenanthub.local', name: 'Charlie Lin (Demo)', isPlatformAdmin: false },
      { email: 'platform@tenanthub.local', name: 'Platform Operator (Demo)', isPlatformAdmin: true },
    ];

    const userMap = new Map<string, string>();
    for (const u of demoUsers) {
      const user = await prisma.user.upsert({
        where: { email: u.email },
        update: { name: u.name, emailVerified: true },
        create: {
          email: u.email,
          name: u.name,
          passwordHash,
          emailVerified: true,
        },
      });
      userMap.set(u.email, user.id);

      if (u.isPlatformAdmin) {
        await prisma.platformRoleAssignment.upsert({
          where: { userId_role: { userId: user.id, role: 'PLATFORM_ADMIN' } },
          update: {},
          create: { userId: user.id, role: 'PLATFORM_ADMIN' },
        });
      }
    }

    // 3. Seed 3 Distinct Demo Tenants
    const demoTenants = [
      {
        slug: 'acme-engineering',
        name: 'Acme Engineering (Demo)',
        planCode: 'pro',
        primaryColor: '#0f766e',
        members: [
          { email: 'alice@tenanthub.local', role: BuiltInRoleSlugs.OWNER },
          { email: 'bob@tenanthub.local', role: BuiltInRoleSlugs.ADMIN },
          { email: 'charlie@tenanthub.local', role: BuiltInRoleSlugs.GUEST },
        ],
        projects: [
          { key: 'CORE', name: 'Core Platform API', visibility: 'PUBLIC' as const },
          { key: 'SEC', name: 'Security & Compliance (Private)', visibility: 'PRIVATE' as const },
        ],
      },
      {
        slug: 'northstar-design',
        name: 'Northstar Design Studio (Demo)',
        planCode: 'starter',
        primaryColor: '#0369a1',
        members: [
          { email: 'bob@tenanthub.local', role: BuiltInRoleSlugs.OWNER },
          { email: 'alice@tenanthub.local', role: BuiltInRoleSlugs.MEMBER },
        ],
        projects: [
          { key: 'CORE', name: 'Design System v3', visibility: 'PUBLIC' as const },
          { key: 'BRAND', name: 'Brand Refresh', visibility: 'PRIVATE' as const },
        ],
      },
      {
        slug: 'cobalt-ventures',
        name: 'Cobalt Ventures (Demo)',
        planCode: 'free',
        primaryColor: '#4338ca',
        members: [
          { email: 'charlie@tenanthub.local', role: BuiltInRoleSlugs.OWNER },
        ],
        projects: [{ key: 'DEAL', name: 'Deal Pipeline', visibility: 'PUBLIC' as const }],
      },
    ];

    for (const tDef of demoTenants) {
      const tenant = await prisma.tenant.upsert({
        where: { slug: tDef.slug },
        update: { name: tDef.name, lifecycle: 'ACTIVE', onboardingComplete: true },
        create: {
          slug: tDef.slug,
          name: tDef.name,
          lifecycle: 'ACTIVE',
          onboardingStep: 4,
          onboardingComplete: true,
        },
      });

      const planVersionId = planVersionMap.get(tDef.planCode)!;

      await withTenantContext(prisma, tenant.id, async (tx) => {
        await tx.tenantSettings.upsert({
          where: { tenantId: tenant.id },
          update: { primaryColor: tDef.primaryColor },
          create: { tenantId: tenant.id, primaryColor: tDef.primaryColor },
        });

        const now = new Date();
        const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        await tx.subscription.upsert({
          where: { tenantId: tenant.id },
          update: { planVersionId, status: 'active' },
          create: {
            tenantId: tenant.id,
            planVersionId,
            provider: 'mock',
            providerSubscriptionId: `mock_sub_${tenant.slug}`,
            status: 'active',
            cadence: 'monthly',
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
        });

        // Provision built-in roles
        const roleIdMap = new Map<BuiltInRoleSlug, string>();
        for (const [slug, perms] of Object.entries(BUILT_IN_ROLE_PERMISSIONS) as Array<
          [BuiltInRoleSlug, readonly string[]]
        >) {
          const role = await tx.tenantRole.upsert({
            where: { tenantId_slug: { tenantId: tenant.id, slug } },
            update: {},
            create: {
              tenantId: tenant.id,
              slug,
              name: slug.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
              isBuiltIn: true,
            },
          });
          roleIdMap.set(slug, role.id);

          for (const perm of perms) {
            await tx.tenantRolePermission.upsert({
              where: {
                tenantId_roleId_permission: {
                  tenantId: tenant.id,
                  roleId: role.id,
                  permission: perm,
                },
              },
              update: {},
              create: {
                tenantId: tenant.id,
                roleId: role.id,
                permission: perm,
              },
            });
          }
        }

        // Provision memberships
        const membershipMap = new Map<string, string>();
        for (const mDef of tDef.members) {
          const userId = userMap.get(mDef.email)!;
          const membership = await tx.tenantMembership.upsert({
            where: { tenantId_userId: { tenantId: tenant.id, userId } },
            update: { state: 'ACTIVE' },
            create: { tenantId: tenant.id, userId, state: 'ACTIVE' },
          });
          membershipMap.set(mDef.email, membership.id);

          const roleId = roleIdMap.get(mDef.role)!;
          await tx.membershipRole.upsert({
            where: {
              tenantId_membershipId_roleId: {
                tenantId: tenant.id,
                membershipId: membership.id,
                roleId,
              },
            },
            update: {},
            create: {
              tenantId: tenant.id,
              membershipId: membership.id,
              roleId,
            },
          });
        }

        // Provision projects, statuses, and sample tasks
        const ownerEmail = tDef.members[0]!.email;
        const ownerUserId = userMap.get(ownerEmail)!;
        const ownerMembershipId = membershipMap.get(ownerEmail)!;

        for (const pDef of tDef.projects) {
          const project = await tx.project.upsert({
            where: { tenantId_key: { tenantId: tenant.id, key: pDef.key } },
            update: { name: pDef.name, visibility: pDef.visibility },
            create: {
              tenantId: tenant.id,
              key: pDef.key,
              name: pDef.name,
              visibility: pDef.visibility,
              createdById: ownerUserId,
            },
          });

          await tx.projectMember.upsert({
            where: {
              tenantId_projectId_membershipId: {
                tenantId: tenant.id,
                projectId: project.id,
                membershipId: ownerMembershipId,
              },
            },
            update: { canManage: true },
            create: {
              tenantId: tenant.id,
              projectId: project.id,
              membershipId: ownerMembershipId,
              canManage: true,
            },
          });

          const statusNames = ['Backlog', 'Ready', 'In Progress', 'Review', 'Done'];
          const statusIds: string[] = [];
          for (let i = 0; i < statusNames.length; i++) {
            const s = await tx.projectStatus.upsert({
              where: {
                tenantId_projectId_name: {
                  tenantId: tenant.id,
                  projectId: project.id,
                  name: statusNames[i]!,
                },
              },
              update: { position: i, isDone: statusNames[i] === 'Done' },
              create: {
                tenantId: tenant.id,
                projectId: project.id,
                name: statusNames[i]!,
                position: i,
                isDone: statusNames[i] === 'Done',
              },
            });
            statusIds.push(s.id);
          }

          const taskKey = `${pDef.key}-1`;
          await tx.task.upsert({
            where: { tenantId_key: { tenantId: tenant.id, key: taskKey } },
            update: {},
            create: {
              tenantId: tenant.id,
              projectId: project.id,
              statusId: statusIds[2]!,
              key: taskKey,
              title: `Initial setup for ${pDef.name}`,
              description: 'Demo task seeded for workspace verification.',
              priority: 'HIGH',
              position: 1000,
              reporterId: ownerUserId,
            },
          });
        }

        // Provision Quota Counters
        await tx.quotaCounter.upsert({
          where: {
            tenantId_resourceType: { tenantId: tenant.id, resourceType: 'ACTIVE_SEATS' },
          },
          update: { usedValue: BigInt(tDef.members.length) },
          create: {
            tenantId: tenant.id,
            resourceType: 'ACTIVE_SEATS',
            usedValue: BigInt(tDef.members.length),
          },
        });

        await tx.quotaCounter.upsert({
          where: {
            tenantId_resourceType: { tenantId: tenant.id, resourceType: 'ACTIVE_PROJECTS' },
          },
          update: { usedValue: BigInt(tDef.projects.length) },
          create: {
            tenantId: tenant.id,
            resourceType: 'ACTIVE_PROJECTS',
            usedValue: BigInt(tDef.projects.length),
          },
        });

        await tx.quotaCounter.upsert({
          where: {
            tenantId_resourceType: { tenantId: tenant.id, resourceType: 'STORAGE_BYTES' },
          },
          update: { usedValue: BigInt(0) },
          create: {
            tenantId: tenant.id,
            resourceType: 'STORAGE_BYTES',
            usedValue: BigInt(0),
          },
        });
      });
    }

    console.log('Seeded 4 plans, 4 demo users, and 3 demo tenants successfully.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

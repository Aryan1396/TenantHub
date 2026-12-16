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
  const data = (await res.json()) as { tokens: { accessToken: string } };
  return data.tokens.accessToken;
}

describe.skipIf(!RUN_LIVE)('Test 1: Cross-Tenant API Isolation Across All Endpoints', () => {
  const prisma = createPrismaClient(process.env.DATABASE_OWNER_URL);
  let tokenA = '';
  let tenantAId = '';
  const targets: Array<{
    tenantId: string;
    projectId: string;
    taskId: string;
    membershipId: string;
    roleId: string;
  }> = [];

  beforeAll(async () => {
    tokenA = await login('bench-owner-001@tenanthub.local');
    const tenantA = await prisma.tenant.findUnique({ where: { slug: 'bench-tenant-001' } });
    tenantAId = tenantA!.id;

    // Collect 5 target tenants (bench-tenant-002 .. bench-tenant-006)
    for (let i = 2; i <= 6; i++) {
      const pad = String(i).padStart(3, '0');
      const t = await prisma.tenant.findUnique({ where: { slug: `bench-tenant-${pad}` } });
      const data = await withTenantContext(prisma, t!.id, async (tx) => {
        const project = await tx.project.findFirst({ where: { tenantId: t!.id } });
        const task = await tx.task.findFirst({ where: { tenantId: t!.id } });
        const membership = await tx.tenantMembership.findFirst({ where: { tenantId: t!.id } });
        const role = await tx.tenantRole.findFirst({ where: { tenantId: t!.id } });
        return {
          tenantId: t!.id,
          projectId: project!.id,
          taskId: task!.id,
          membershipId: membership!.id,
          roleId: role!.id,
        };
      });
      targets.push(data);
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects every cross-tenant read, edit, and delete attempt across all endpoints (0 leaks)', async () => {
    let totalAttempts = 0;
    let leaks = 0;
    const testedEndpoints = new Set<string>();

    const headers = {
      Authorization: `Bearer ${tokenA}`,
      'Content-Type': 'application/json',
    };

    const runAttempt = async (endpointName: string, url: string, init: RequestInit) => {
      testedEndpoints.add(endpointName);
      totalAttempts++;
      const res = await fetch(url, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
      if (res.status < 400) {
        leaks++;
      }
      expect(res.status).toBeGreaterThanOrEqual(400);
    };

    for (const target of targets) {
      const b = target.tenantId;
      // 1. Tenant overview & settings
      await runAttempt('GET /tenants/:tenantId', `${API_URL}/tenants/${b}`, { method: 'GET' });
      await runAttempt('PATCH /tenants/:tenantId/settings', `${API_URL}/tenants/${b}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({ name: 'Hacked' }),
      });

      // 2. Members & roles
      await runAttempt('GET /tenants/:tenantId/members', `${API_URL}/tenants/${b}/members`, {
        method: 'GET',
      });
      await runAttempt(
        'PATCH /tenants/:tenantId/members/:id/role',
        `${API_URL}/tenants/${b}/members/${target.membershipId}/role`,
        { method: 'PATCH', body: JSON.stringify({ roleId: target.roleId }) },
      );
      await runAttempt(
        'DELETE /tenants/:tenantId/members/:id',
        `${API_URL}/tenants/${b}/members/${target.membershipId}`,
        { method: 'DELETE' },
      );

      // 3. Projects & tasks (including guessing IDs under Tenant A's route!)
      await runAttempt('GET /tenants/:tenantId/projects', `${API_URL}/tenants/${b}/projects`, {
        method: 'GET',
      });
      await runAttempt(
        'GET /tenants/:tenantA/projects/:foreignProjectId',
        `${API_URL}/tenants/${tenantAId}/projects/${target.projectId}`,
        { method: 'GET' },
      );
      await runAttempt(
        'GET /tenants/:tenantB/projects/:projectId',
        `${API_URL}/tenants/${b}/projects/${target.projectId}`,
        { method: 'GET' },
      );
      await runAttempt(
        'PATCH /tenants/:tenantA/tasks/:foreignTaskId',
        `${API_URL}/tenants/${tenantAId}/tasks/${target.taskId}`,
        { method: 'PATCH', body: JSON.stringify({ version: 1, title: 'Hacked' }) },
      );
      await runAttempt(
        'DELETE /tenants/:tenantA/tasks/:foreignTaskId',
        `${API_URL}/tenants/${tenantAId}/tasks/${target.taskId}`,
        { method: 'DELETE' },
      );
      await runAttempt(
        'POST /tenants/:tenantA/tasks/:foreignTaskId/comments',
        `${API_URL}/tenants/${tenantAId}/tasks/${target.taskId}/comments`,
        { method: 'POST', body: JSON.stringify({ body: 'Cross-tenant comment' }) },
      );

      // 4. Billing, usage, audit, search, files, notifications
      await runAttempt('GET /tenants/:tenantId/usage', `${API_URL}/tenants/${b}/usage`, {
        method: 'GET',
      });
      await runAttempt(
        'GET /tenants/:tenantId/billing/subscription',
        `${API_URL}/tenants/${b}/billing/subscription`,
        { method: 'GET' },
      );
      await runAttempt('GET /tenants/:tenantId/audit', `${API_URL}/tenants/${b}/audit`, {
        method: 'GET',
      });
      await runAttempt('GET /tenants/:tenantId/search', `${API_URL}/tenants/${b}/search?q=bench`, {
        method: 'GET',
      });
      await runAttempt('GET /tenants/:tenantId/files', `${API_URL}/tenants/${b}/files`, {
        method: 'GET',
      });
      await runAttempt(
        'GET /tenants/:tenantId/notifications',
        `${API_URL}/tenants/${b}/notifications`,
        { method: 'GET' },
      );

      // 5. Forged x-tenant-id header on Tenant A's route
      await runAttempt(
        'FORGED x-tenant-id header',
        `${API_URL}/tenants/${tenantAId}/projects`,
        { method: 'GET', headers: { 'x-tenant-id': b } },
      );
    }

    // Repeat under concurrent load (20 parallel cross-tenant + legitimate requests)
    const loadPromises = Array.from({ length: 20 }, async (_, idx) => {
      const target = targets[idx % targets.length]!;
      totalAttempts++;
      const res = await fetch(`${API_URL}/tenants/${target.tenantId}/projects`, { headers });
      if (res.status < 400) leaks++;
      expect(res.status).toBeGreaterThanOrEqual(400);
    });
    await Promise.all(loadPromises);

    console.log(
      `[TEST 1 RESULT] ${totalAttempts} cross-tenant attempts across ${testedEndpoints.size} endpoints, ${leaks} data leaks`,
    );
    expect(leaks).toBe(0);
  });
});

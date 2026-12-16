import { SignJWT } from 'jose';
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

describe.skipIf(!RUN_LIVE)('Test 5: Permission Matrix & Auth/Invitation Edge Cases', () => {
  const prisma = createPrismaClient(process.env.DATABASE_OWNER_URL);
  let tenantId = '';
  let projectId = '';
  let memberRoleId = '';

  let ownerToken = '';
  let memberToken = '';
  let guestToken = '';

  beforeAll(async () => {
    const tenant = await prisma.tenant.findUnique({ where: { slug: 'bench-tenant-001' } });
    tenantId = tenant!.id;

    const info = await withTenantContext(prisma, tenantId, async (tx) => {
      const p = await tx.project.findFirst({ where: { tenantId } });
      const r = await tx.tenantRole.findUnique({
        where: { tenantId_slug: { tenantId, slug: 'member' } },
      });
      return { projectId: p!.id, memberRoleId: r!.id };
    });
    projectId = info.projectId;
    memberRoleId = info.memberRoleId;

    [ownerToken, memberToken, guestToken] = await Promise.all([
      login('bench-owner-001@tenanthub.local'),
      login('bench-member-001@tenanthub.local'),
      login('bench-guest-001@tenanthub.local'),
    ]);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('verifies 3-role permission matrix plus expired token, tampered token, and reused invitation', async () => {
    type Case = {
      name: string;
      token: string;
      method: string;
      path: string;
      body?: object;
      expectOk: boolean;
      expectedStatus?: number;
    };

    const cases: Case[] = [
      // Role 1: Owner
      { name: 'Owner GET overview', token: ownerToken, method: 'GET', path: `/tenants/${tenantId}`, expectOk: true },
      { name: 'Owner PATCH settings', token: ownerToken, method: 'PATCH', path: `/tenants/${tenantId}/settings`, body: { timezone: 'UTC' }, expectOk: true },
      { name: 'Owner GET members', token: ownerToken, method: 'GET', path: `/tenants/${tenantId}/members`, expectOk: true },
      { name: 'Owner GET billing', token: ownerToken, method: 'GET', path: `/tenants/${tenantId}/billing/subscription`, expectOk: true },
      { name: 'Owner GET audit', token: ownerToken, method: 'GET', path: `/tenants/${tenantId}/audit`, expectOk: true },
      { name: 'Owner POST task', token: ownerToken, method: 'POST', path: `/tenants/${tenantId}/projects/${projectId}/tasks`, body: { title: 'Matrix Owner Task' }, expectOk: true },

      // Role 2: Member
      { name: 'Member GET overview', token: memberToken, method: 'GET', path: `/tenants/${tenantId}`, expectOk: true },
      { name: 'Member PATCH settings (denied)', token: memberToken, method: 'PATCH', path: `/tenants/${tenantId}/settings`, body: { timezone: 'UTC' }, expectOk: false, expectedStatus: 403 },
      { name: 'Member GET members', token: memberToken, method: 'GET', path: `/tenants/${tenantId}/members`, expectOk: true },
      { name: 'Member GET billing (denied)', token: memberToken, method: 'GET', path: `/tenants/${tenantId}/billing/subscription`, expectOk: false, expectedStatus: 403 },
      { name: 'Member GET audit (denied)', token: memberToken, method: 'GET', path: `/tenants/${tenantId}/audit`, expectOk: false, expectedStatus: 403 },
      { name: 'Member POST task', token: memberToken, method: 'POST', path: `/tenants/${tenantId}/projects/${projectId}/tasks`, body: { title: 'Matrix Member Task' }, expectOk: true },

      // Role 3: Guest
      { name: 'Guest GET overview', token: guestToken, method: 'GET', path: `/tenants/${tenantId}`, expectOk: true },
      { name: 'Guest PATCH settings (denied)', token: guestToken, method: 'PATCH', path: `/tenants/${tenantId}/settings`, body: { timezone: 'UTC' }, expectOk: false, expectedStatus: 403 },
      { name: 'Guest GET members (denied)', token: guestToken, method: 'GET', path: `/tenants/${tenantId}/members`, expectOk: false, expectedStatus: 403 },
      { name: 'Guest GET billing (denied)', token: guestToken, method: 'GET', path: `/tenants/${tenantId}/billing/subscription`, expectOk: false, expectedStatus: 403 },
      { name: 'Guest GET projects', token: guestToken, method: 'GET', path: `/tenants/${tenantId}/projects`, expectOk: true },
      { name: 'Guest POST task (denied)', token: guestToken, method: 'POST', path: `/tenants/${tenantId}/projects/${projectId}/tasks`, body: { title: 'Matrix Guest Task' }, expectOk: false, expectedStatus: 403 },
    ];

    let passed = 0;
    const totalCases = cases.length + 3; // +3 for expired token, tampered token, reused invite

    for (const c of cases) {
      const res = await fetch(`${API_URL}${c.path}`, {
        method: c.method,
        headers: {
          Authorization: `Bearer ${c.token}`,
          'Content-Type': 'application/json',
        },
        ...(c.body ? { body: JSON.stringify(c.body) } : {}),
      });
      const ok = c.expectOk ? res.status >= 200 && res.status < 300 : res.status === (c.expectedStatus ?? 403);
      expect(ok, `Case failed: ${c.name} (got ${res.status})`).toBe(true);
      if (ok) passed++;
    }

    // Edge case 1: Expired JWT access token
    const secret = process.env.JWT_ACCESS_SECRET || 'dev-only-access-secret-change-in-production-min-32-chars';
    const expiredJwt = await new SignJWT({ email: 'bench-owner-001@tenanthub.local', sid: '00000000-0000-4000-8000-000000000001', av: 1 })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('00000000-0000-4000-8000-000000000002')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 10)
      .sign(new TextEncoder().encode(secret));

    const expiredRes = await fetch(`${API_URL}/tenants/${tenantId}`, {
      headers: { Authorization: `Bearer ${expiredJwt}` },
    });
    expect(expiredRes.status).toBe(401);
    if (expiredRes.status === 401) passed++;

    // Edge case 2: Tampered JWT access token
    const tamperedJwt = `${ownerToken.slice(0, -6)}XXXXXX`;
    const tamperedRes = await fetch(`${API_URL}/tenants/${tenantId}`, {
      headers: { Authorization: `Bearer ${tamperedJwt}` },
    });
    expect(tamperedRes.status).toBe(401);
    if (tamperedRes.status === 401) passed++;

    // Edge case 3: Reused invitation link
    const inviteEmail = `reused-invite-${Date.now()}@tenanthub.local`;
    await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inviteEmail, name: 'Invitee', password: 'DemoPassword123!' }),
    });
    const inviteeToken = await login(inviteEmail);

    const invRes = await fetch(`${API_URL}/tenants/${tenantId}/invitations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inviteEmail, roleId: memberRoleId }),
    });
    const invBody = (await invRes.json()) as { inviteToken: string };

    const accept1 = await fetch(`${API_URL}/invitations/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${inviteeToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: invBody.inviteToken }),
    });
    expect(accept1.status).toBe(201);

    const accept2 = await fetch(`${API_URL}/invitations/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${inviteeToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: invBody.inviteToken }),
    });
    expect(accept2.status).toBe(409);
    if (accept2.status === 409) passed++;

    console.log(`[TEST 5 RESULT] ${passed} of ${totalCases} cases behave as expected`);
    expect(passed).toBe(totalCases);
  });
});

import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '10s', target: 50 },
    { duration: '25s', target: 120 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],
  },
};

const BASE_URL = __ENV.API_URL || 'http://host.docker.internal:4000/api/v1';

export function setup() {
  const contexts = [];
  // Log in 10 distinct tenants so load is distributed across tenants
  for (let i = 1; i <= 10; i++) {
    const pad = String(i).padStart(3, '0');
    const loginRes = http.post(
      `${BASE_URL}/auth/login`,
      JSON.stringify({
        email: `bench-owner-${pad}@tenanthub.local`,
        password: 'DemoPassword123!',
      }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    const token = loginRes.json('tokens.accessToken');
    const tenantsRes = http.get(`${BASE_URL}/me/tenants`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const tenantId = tenantsRes.json('0.tenant.id');
    const projectsRes = http.get(`${BASE_URL}/tenants/${tenantId}/projects`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const projectId = projectsRes.json('items.0.id');
    contexts.push({ token, tenantId, projectId });
  }
  return { contexts };
}

export default function (data) {
  const ctx = data.contexts[__VU % data.contexts.length];
  const headers = {
    Authorization: `Bearer ${ctx.token}`,
    'Content-Type': 'application/json',
  };

  // Mix of reads (80%) and writes (20%)
  const r = Math.random();
  if (r < 0.3) {
    const res = http.get(`${BASE_URL}/tenants/${ctx.tenantId}`, { headers });
    check(res, { 'overview 200': (resp) => resp.status === 200 });
  } else if (r < 0.6) {
    const res = http.get(`${BASE_URL}/tenants/${ctx.tenantId}/projects/${ctx.projectId}/tasks`, {
      headers,
    });
    check(res, { 'tasks 200': (resp) => resp.status === 200 });
  } else if (r < 0.8) {
    const res = http.get(`${BASE_URL}/tenants/${ctx.tenantId}/reports/summary`, { headers });
    check(res, { 'summary 200': (resp) => resp.status === 200 });
  } else {
    const res = http.post(
      `${BASE_URL}/tenants/${ctx.tenantId}/projects/${ctx.projectId}/tasks`,
      JSON.stringify({ title: `k6 task vu=${__VU} iter=${__ITER}` }),
      { headers },
    );
    check(res, { 'create task 201': (resp) => resp.status === 201 });
  }

  sleep(0.2);
}

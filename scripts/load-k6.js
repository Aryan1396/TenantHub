import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 50 },
    { duration: '1m', target: 100 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<200'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api/v1';

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email: 'alice@tenanthub.local', password: 'DemoPassword123!' }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  const body = loginRes.json();
  const token = body.tokens.accessToken;

  const tenantsRes = http.get(`${BASE_URL}/me/tenants`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const tenantId = tenantsRes.json()[0].tenant.id;
  return { token, tenantId };
}

export default function (data) {
  const headers = { Authorization: `Bearer ${data.token}` };
  const res = http.get(`${BASE_URL}/tenants/${data.tenantId}/projects`, { headers });
  check(res, { 'status is 200': (r) => r.status === 200 });
  sleep(0.5);
}

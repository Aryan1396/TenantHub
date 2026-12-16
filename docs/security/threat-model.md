# TenantHub Security & Threat Model

## 1. Trust Boundaries
- **Public Internet -> Nginx / API**: Untrusted input, headers (`Host`, `X-Tenant-Id`), and cookies.
- **API -> PostgreSQL (`tenanthub_app`)**: Trusted only after JWT verification, route tenant resolution, membership check, and RBAC/entitlement evaluation.
- **External Billing Webhooks -> API**: Untrusted until HMAC-SHA256 signature verification against exact `rawBody`.
- **API / Worker -> Outbound Webhooks**: SSRF boundary; private/loopback/link-local IPs and non-HTTPS (in production) are blocked.

## 2. Key Abuse Cases & Defenses
| Threat | Defense | Verification |
| --- | --- | --- |
| Cross-tenant ID enumeration / BOLA | Route `:tenantId` verified against membership; PostgreSQL `FORCE RLS` + composite FKs; 404 on hidden resources | `tests/tenant-isolation/rls-isolation.test.ts` |
| Forged `x-tenant-id` header | `TenantContextGuard` rejects header/route mismatches with `403 TENANT_MISMATCH` | `TenantContextGuard` |
| Privilege escalation via custom roles | `canDelegatePermissions()` ensures actor holds every delegated permission; owner-only permissions protected | `packages/authorization/src/index.test.ts` |
| Concurrent last-owner removal | `FOR UPDATE` lock on owner `membership_roles` rows before removal/demotion | `MembershipsService.assertNotLastOwner` |
| Quota race condition | `SELECT ... FOR UPDATE` on `quota_counters` inside resource creation transaction | `tests/concurrency/quota-race.test.ts` |
| Webhook replay / spoofing | Raw-body HMAC verification + durable `webhook_inbox_events` unique `(provider, provider_event_id)` | `BillingService.ingestWebhook` |
| CSV formula injection | `sanitizeCsvCell()` neutralizes leading `=`, `+`, `-`, `@`, `\t`, `\r` | `packages/api/src/modules/audit/audit.module.ts` |
| SSRF on outbound webhooks | `assertSafeWebhookUrl()` blocks loopback, RFC1918, link-local, `.local`, `.internal` | `IntegrationsController` |

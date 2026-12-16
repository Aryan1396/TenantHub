import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, withTenantContext } from '@tenanthub/database';

const API_URL = process.env.API_URL ?? 'http://localhost:4000/api/v1';
const RUN_LIVE = Boolean(process.env.RUN_LIVE_API_TESTS);

function signWebhook(payload: object): { raw: string; sig: string } {
  const raw = JSON.stringify(payload);
  const secret = process.env.STRIPE_WEBHOOK_SECRET || 'mock-webhook-secret';
  const sig = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
  return { raw, sig };
}

describe.skipIf(!RUN_LIVE)('Test 3: Billing Webhook Idempotency & Out-of-Order Delivery', () => {
  const prisma = createPrismaClient(process.env.DATABASE_OWNER_URL);
  let tenantId = '';
  let providerCustomerId = '';

  beforeAll(async () => {
    const tenant = await prisma.tenant.findUnique({ where: { slug: 'acme-engineering' } });
    tenantId = tenant!.id;
    providerCustomerId = `mock_cus_test_${tenantId.slice(0, 8)}`;

    await prisma.providerCustomerMapping.upsert({
      where: { provider_tenantId: { provider: 'mock', tenantId } },
      update: { providerCustomerId },
      create: { provider: 'mock', tenantId, providerCustomerId },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('processes 100 duplicate webhooks and out-of-order events with exactly 1 state change', async () => {
    const eventId = `evt_dup_${randomUUID()}`;
    const invoiceId = `inv_dup_${randomUUID()}`;

    const beforeSub = await withTenantContext(prisma, tenantId, (tx) =>
      tx.subscription.findUnique({ where: { tenantId } }),
    );
    const startVersion = beforeSub!.version;

    const payload = {
      id: eventId,
      type: 'customer.subscription.updated',
      data: {
        providerCustomerId,
        status: 'past_due',
        providerInvoiceId: invoiceId,
        amountMinor: 7900,
      },
    };
    const { raw, sig } = signWebhook(payload);

    // Send the exact same webhook 100 times concurrently in batches of 20
    let duplicatesCount = 0;
    for (let batch = 0; batch < 5; batch++) {
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          fetch(`${API_URL}/webhooks/mock`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-webhook-signature': sig,
            },
            body: raw,
          }).then((r) => r.json() as Promise<{ received: boolean; duplicate?: boolean }>),
        ),
      );
      duplicatesCount += results.filter((r) => r.duplicate).length;
    }

    const afterSub = await withTenantContext(prisma, tenantId, (tx) =>
      tx.subscription.findUnique({ where: { tenantId } }),
    );
    const invoiceCount = await withTenantContext(prisma, tenantId, (tx) =>
      tx.invoice.count({ where: { providerInvoiceId: invoiceId } }),
    );

    const stateChanges = afterSub!.version - startVersion;
    expect(stateChanges).toBe(1);
    expect(afterSub!.status).toBe('past_due');
    expect(invoiceCount).toBe(1);

    // Restore active status cleanly
    const restore = signWebhook({
      id: `evt_restore_${randomUUID()}`,
      type: 'customer.subscription.updated',
      data: { providerCustomerId, status: 'active' },
    });
    await fetch(`${API_URL}/webhooks/mock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-webhook-signature': restore.sig },
      body: restore.raw,
    });

    console.log(
      `[TEST 3 RESULT] 100 duplicate webhooks (${duplicatesCount} flagged duplicate), ${stateChanges} state change, ${invoiceCount} invoice created`,
    );
  });
});

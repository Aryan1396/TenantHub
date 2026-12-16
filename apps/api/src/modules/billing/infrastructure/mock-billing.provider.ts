import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  BillingProviderPort,
  CheckoutSessionInput,
  CheckoutSessionResult,
} from '../domain/billing-provider.port.js';

@Injectable()
export class MockBillingProvider implements BillingProviderPort {
  public readonly providerName = 'mock';

  async ensureCustomer(tenantId: string): Promise<string> {
    return `mock_cus_${tenantId.slice(0, 8)}`;
  }

  async createCheckoutAndActivate(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const now = new Date();
    const days = input.cadence === 'annual' ? 365 : 30;
    const periodEnd = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    return {
      checkoutId: `mock_chk_${randomUUID().slice(0, 12)}`,
      providerSubscriptionId: `mock_sub_${input.tenantId.slice(0, 8)}_${Date.now()}`,
      providerInvoiceId: `mock_inv_${randomUUID().slice(0, 12)}`,
      status: 'active',
      amountMinor: 0, // Filled from authoritative server-side PlanPrice
      currency: 'usd',
      periodStart: now,
      periodEnd,
    };
  }

  async cancelSubscriptionAtPeriodEnd(_providerSubscriptionId: string): Promise<void> {
    // Mock provider acknowledges cancellation
  }

  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
    const secret = process.env.STRIPE_WEBHOOK_SECRET || 'mock-webhook-secret';
    if (!signatureHeader) return false;
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const actual = signatureHeader.replace(/^sha256=/, '');
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  }
}

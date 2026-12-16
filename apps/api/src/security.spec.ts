import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sanitizeCsvCell } from './modules/audit/audit.module.js';
import { MockBillingProvider } from './modules/billing/infrastructure/mock-billing.provider.js';
import { assertSafeWebhookUrl } from './modules/integrations/integrations.module.js';

describe('Security Controls Unit Tests', () => {
  it('neutralizes CSV formula injection payloads', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe('"\'+SUM(A1:A2)"');
    expect(sanitizeCsvCell('-1+1')).toBe('"\'-1+1"');
    expect(sanitizeCsvCell('@HYPERLINK("http://evil")')).toBe('"\'@HYPERLINK(""http://evil"")"');
    expect(sanitizeCsvCell('normal text')).toBe('"normal text"');
  });

  it('blocks SSRF targets for outbound webhooks', () => {
    expect(() => assertSafeWebhookUrl('http://127.0.0.1:8080/hook')).toThrow();
    expect(() => assertSafeWebhookUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => assertSafeWebhookUrl('http://10.0.0.5/internal')).toThrow();
    expect(() => assertSafeWebhookUrl('http://localhost:4000/hook')).toThrow();
    expect(() => assertSafeWebhookUrl('https://hooks.example.com/webhook')).not.toThrow();
  });

  it('verifies HMAC-SHA256 webhook signatures strictly against rawBody', () => {
    const provider = new MockBillingProvider();
    const rawBody = Buffer.from(JSON.stringify({ id: 'evt_1', type: 'invoice.paid' }));
    const secret = process.env.STRIPE_WEBHOOK_SECRET || 'mock-webhook-secret';
    const validSig = createHmac('sha256', secret).update(rawBody).digest('hex');

    expect(provider.verifyWebhookSignature(rawBody, `sha256=${validSig}`)).toBe(true);
    expect(provider.verifyWebhookSignature(rawBody, 'sha256=invalid')).toBe(false);
    expect(provider.verifyWebhookSignature(rawBody, undefined)).toBe(false);
  });
});

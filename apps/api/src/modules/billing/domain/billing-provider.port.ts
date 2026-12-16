export interface CheckoutSessionInput {
  tenantId: string;
  providerCustomerId: string;
  providerPriceId: string;
  cadence: 'monthly' | 'annual';
  idempotencyKey: string;
}

export interface CheckoutSessionResult {
  checkoutId: string;
  providerSubscriptionId: string;
  providerInvoiceId: string;
  status: 'active' | 'trialing';
  amountMinor: number;
  currency: string;
  periodStart: Date;
  periodEnd: Date;
}

export interface BillingProviderPort {
  readonly providerName: string;
  ensureCustomer(tenantId: string, name: string): Promise<string>;
  createCheckoutAndActivate(input: CheckoutSessionInput): Promise<CheckoutSessionResult>;
  cancelSubscriptionAtPeriodEnd(providerSubscriptionId: string): Promise<void>;
  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean;
}

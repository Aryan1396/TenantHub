import { createHash, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { RequestTenantContext } from '@tenanthub/authorization';
import { ErrorCodes, type BillingStatus } from '@tenanthub/contracts';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { MockBillingProvider } from './infrastructure/mock-billing.provider.js';

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mockProvider: MockBillingProvider,
  ) {}

  async listPublicPlans() {
    return this.prisma.withGlobal((tx) =>
      tx.plan.findMany({
        where: { isPublic: true },
        orderBy: { sortOrder: 'asc' },
        include: {
          versions: {
            where: { isActive: true },
            orderBy: { version: 'desc' },
            take: 1,
            include: {
              prices: true,
              entitlements: true,
            },
          },
        },
      }),
    );
  }

  async getTenantBilling(ctx: RequestTenantContext) {
    const subscription = await this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { tenantId: ctx.tenantId } });
      const invoices = await tx.invoice.findMany({
        where: { tenantId: ctx.tenantId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      });
      return { sub, invoices };
    });

    const planVersion = subscription.sub
      ? await this.prisma.withGlobal((tx) =>
          tx.planVersion.findUnique({
            where: { id: subscription.sub!.planVersionId },
            include: { plan: true, entitlements: true, prices: true },
          }),
        )
      : null;

    return {
      subscription: subscription.sub,
      planVersion,
      invoices: subscription.invoices,
    };
  }

  /**
   * Idempotent checkout & plan upgrade using server-selected PlanPrice.
   * Never calls external provider inside a long DB transaction.
   */
  async changePlan(
    ctx: RequestTenantContext,
    input: { planCode: string; cadence: 'monthly' | 'annual'; idempotencyKey?: string },
  ) {
    const idempotencyKey = input.idempotencyKey ?? randomUUID();

    // 1. Check idempotency record
    const existingOp = await this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.billingOperation.findUnique({
        where: {
          tenantId_operationType_idempotencyKey: {
            tenantId: ctx.tenantId,
            operationType: 'change_plan',
            idempotencyKey,
          },
        },
      }),
    );

    if (existingOp?.status === 'COMPLETED' && existingOp.resultPayload) {
      return existingOp.resultPayload;
    }

    // 2. Resolve authoritative server-side PlanPrice (never trust client price)
    const targetPlan = await this.prisma.withGlobal((tx) =>
      tx.plan.findUnique({
        where: { code: input.planCode },
        include: {
          versions: {
            where: { isActive: true },
            orderBy: { version: 'desc' },
            take: 1,
            include: {
              prices: {
                where: { cadence: input.cadence, provider: this.mockProvider.providerName },
              },
            },
          },
        },
      }),
    );

    const targetVersion = targetPlan?.versions[0];
    const targetPrice = targetVersion?.prices[0];
    if (!targetVersion || !targetPrice) {
      throw new DomainException(
        ErrorCodes.NOT_FOUND,
        'Requested plan or billing cadence not found',
        HttpStatus.NOT_FOUND,
      );
    }

    // 3. Ensure provider customer mapping
    let mapping = await this.prisma.withGlobal((tx) =>
      tx.providerCustomerMapping.findUnique({
        where: {
          provider_tenantId: {
            provider: this.mockProvider.providerName,
            tenantId: ctx.tenantId,
          },
        },
      }),
    );

    if (!mapping) {
      const providerCustomerId = await this.mockProvider.ensureCustomer(ctx.tenantId);
      mapping = await this.prisma.withGlobal((tx) =>
        tx.providerCustomerMapping.upsert({
          where: {
            provider_tenantId: {
              provider: this.mockProvider.providerName,
              tenantId: ctx.tenantId,
            },
          },
          update: {},
          create: {
            provider: this.mockProvider.providerName,
            providerCustomerId,
            tenantId: ctx.tenantId,
          },
        }),
      );
    }

    // 4. Call external billing provider OUTSIDE DB transaction
    const checkout = await this.mockProvider.createCheckoutAndActivate({
      tenantId: ctx.tenantId,
      providerCustomerId: mapping.providerCustomerId,
      providerPriceId: targetPrice.providerPriceId,
      cadence: input.cadence,
      idempotencyKey,
    });

    // 5. Commit local subscription, invoice, idempotency, and audit atomically
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const sub = await tx.subscription.upsert({
        where: { tenantId: ctx.tenantId },
        update: {
          planVersionId: targetVersion.id,
          provider: this.mockProvider.providerName,
          providerSubscriptionId: checkout.providerSubscriptionId,
          status: checkout.status,
          cadence: input.cadence,
          currentPeriodStart: checkout.periodStart,
          currentPeriodEnd: checkout.periodEnd,
          cancelAtPeriodEnd: false,
          scheduledPlanVersionId: null,
          version: { increment: 1 },
        },
        create: {
          tenantId: ctx.tenantId,
          planVersionId: targetVersion.id,
          provider: this.mockProvider.providerName,
          providerSubscriptionId: checkout.providerSubscriptionId,
          status: checkout.status,
          cadence: input.cadence,
          currentPeriodStart: checkout.periodStart,
          currentPeriodEnd: checkout.periodEnd,
        },
      });

      const invoice = await tx.invoice.create({
        data: {
          tenantId: ctx.tenantId,
          providerInvoiceId: checkout.providerInvoiceId,
          amountMinor: targetPrice.amountMinor,
          currency: targetPrice.currency,
          status: 'paid',
          periodStart: checkout.periodStart,
          periodEnd: checkout.periodEnd,
        },
      });

      const result = { subscription: sub, invoice, planCode: input.planCode };

      await tx.billingOperation.upsert({
        where: {
          tenantId_operationType_idempotencyKey: {
            tenantId: ctx.tenantId,
            operationType: 'change_plan',
            idempotencyKey,
          },
        },
        update: { status: 'COMPLETED', resultPayload: result as object },
        create: {
          tenantId: ctx.tenantId,
          operationType: 'change_plan',
          idempotencyKey,
          status: 'COMPLETED',
          resultPayload: result as object,
        },
      });

      await tx.tenantAuditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          action: 'billing.plan.changed',
          resourceType: 'subscription',
          resourceId: sub.id,
          correlationId: ctx.requestId,
          metadata: { planCode: input.planCode, cadence: input.cadence },
        },
      });

      return result;
    });
  }

  async cancelAtPeriodEnd(ctx: RequestTenantContext) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { tenantId: ctx.tenantId } });
      if (!sub) {
        throw new DomainException(
          ErrorCodes.NOT_FOUND,
          'Subscription not found',
          HttpStatus.NOT_FOUND,
        );
      }

      const updated = await tx.subscription.update({
        where: { tenantId: ctx.tenantId },
        data: { cancelAtPeriodEnd: true, version: { increment: 1 } },
      });

      await tx.tenantAuditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          action: 'billing.subscription.cancel_scheduled',
          resourceType: 'subscription',
          resourceId: sub.id,
          correlationId: ctx.requestId,
        },
      });

      return updated;
    });
  }

  /**
   * Durable webhook inbox ingestion:
   * 1. Verifies HMAC signature against exact rawBody.
   * 2. Persists to `webhook_inbox_events` with unique `(provider, providerEventId)`.
   * 3. Ignores duplicate deliveries idempotently.
   * 4. Quarantines unknown provider customer/subscription mappings rather than guessing tenant.
   */
  async ingestWebhook(
    provider: string,
    rawBody: Buffer,
    signature: string | undefined,
  ): Promise<{ received: boolean; duplicate?: boolean; quarantined?: boolean }> {
    if (!this.mockProvider.verifyWebhookSignature(rawBody, signature)) {
      throw new DomainException(
        ErrorCodes.WEBHOOK_SIGNATURE_INVALID,
        'Invalid webhook signature',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const parsed = JSON.parse(rawBody.toString('utf8')) as {
      id?: string;
      type?: string;
      data?: {
        providerCustomerId?: string;
        providerSubscriptionId?: string;
        status?: BillingStatus;
        providerInvoiceId?: string;
        amountMinor?: number;
      };
    };

    const providerEventId =
      parsed.id ?? createHash('sha256').update(rawBody).digest('hex');
    const eventType = parsed.type ?? 'unknown';

    // Durable inbox insert (unique constraint prevents duplicate processing)
    let inboxEvent;
    try {
      inboxEvent = await this.prisma.withGlobal((tx) =>
        tx.webhookInboxEvent.create({
          data: {
            provider,
            providerEventId,
            eventType,
            payload: parsed as object,
            status: 'PENDING',
          },
        }),
      );
    } catch {
      // Unique constraint violation => duplicate delivery
      return { received: true, duplicate: true };
    }

    // Resolve tenant strictly from backend-created ProviderCustomerMapping
    const customerId = parsed.data?.providerCustomerId;
    if (!customerId) {
      await this.prisma.withGlobal((tx) =>
        tx.webhookInboxEvent.update({
          where: { id: inboxEvent.id },
          data: { quarantined: true, status: 'FAILED', lastError: 'Missing providerCustomerId' },
        }),
      );
      return { received: true, quarantined: true };
    }

    const mapping = await this.prisma.withGlobal((tx) =>
      tx.providerCustomerMapping.findUnique({
        where: { provider_providerCustomerId: { provider, providerCustomerId: customerId } },
      }),
    );

    if (!mapping) {
      await this.prisma.withGlobal((tx) =>
        tx.webhookInboxEvent.update({
          where: { id: inboxEvent.id },
          data: { quarantined: true, status: 'FAILED', lastError: 'Unknown provider customer' },
        }),
      );
      return { received: true, quarantined: true };
    }

    // Apply subscription status update inside tenant RLS transaction
    await this.prisma.withTenant(mapping.tenantId, async (tx) => {
      if (parsed.data?.status) {
        const graceEndsAt =
          parsed.data.status === 'past_due'
            ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
            : null;
        await tx.subscription.updateMany({
          where: { tenantId: mapping.tenantId },
          data: {
            status: parsed.data.status,
            graceEndsAt,
            version: { increment: 1 },
          },
        });
      }

      if (parsed.data?.providerInvoiceId && typeof parsed.data.amountMinor === 'number') {
        const now = new Date();
        await tx.invoice.upsert({
          where: { providerInvoiceId: parsed.data.providerInvoiceId },
          update: {},
          create: {
            tenantId: mapping.tenantId,
            providerInvoiceId: parsed.data.providerInvoiceId,
            amountMinor: parsed.data.amountMinor,
            currency: 'usd',
            status: eventType.includes('failed') ? 'open' : 'paid',
            periodStart: now,
            periodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
          },
        });
      }
    });

    await this.prisma.withGlobal((tx) =>
      tx.webhookInboxEvent.update({
        where: { id: inboxEvent.id },
        data: { status: 'COMPLETED', processedAt: new Date() },
      }),
    );

    return { received: true };
  }
}

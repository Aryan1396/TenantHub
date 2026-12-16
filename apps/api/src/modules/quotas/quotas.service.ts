import { HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCodes, type QuotaResourceType } from '@tenanthub/contracts';
import type { TenantTx } from '@tenanthub/database';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { MetricsService } from '../../infrastructure/metrics.service.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';

export interface QuotaSummary {
  resourceType: QuotaResourceType;
  used: number;
  limit: number;
}

@Injectable()
export class QuotasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
  ) {}

  /**
   * Concurrency-safe quota reservation using row-level FOR UPDATE lock on quota_counters.
   * Must be called inside an active `withTenant` transaction.
   */
  async reserveCapacity(
    tx: TenantTx,
    tenantId: string,
    resourceType: QuotaResourceType,
    delta: number,
    idempotencyKey: string,
  ): Promise<{ used: number; limit: number }> {
    if (delta <= 0) {
      throw new Error('reserveCapacity delta must be positive');
    }

    // 1. Lock the quota counter row in deterministic order
    const rows = await tx.$queryRaw<Array<{ id: string; used_value: bigint }>>`
      SELECT id, used_value
      FROM quota_counters
      WHERE tenant_id = ${tenantId}::uuid AND resource_type = ${resourceType}::"QuotaResourceType"
      FOR UPDATE
    `;

    let currentUsed = Number(rows[0]?.used_value ?? 0n);
    if (rows.length === 0) {
      const created = await tx.quotaCounter.create({
        data: { tenantId, resourceType, usedValue: 0n },
      });
      currentUsed = Number(created.usedValue);
    }

    // 2. Resolve effective limit from active subscription + plan version + overrides
    const limit = await this.getEffectiveLimit(tx, tenantId, resourceType);

    // 3. Check capacity
    if (currentUsed + delta > limit) {
      this.metrics.quotaRejectsTotal.inc({ resource_type: resourceType });
      throw new DomainException(
        ErrorCodes.QUOTA_EXCEEDED,
        `Plan quota exceeded for ${resourceType} (${currentUsed}/${limit}). Upgrade your plan to add more.`,
        HttpStatus.CONFLICT,
        { resourceType, used: currentUsed, limit, requestedDelta: delta },
      );
    }

    // 4. Increment counter & record durable usage event
    const nextUsed = currentUsed + delta;
    await tx.quotaCounter.update({
      where: { tenantId_resourceType: { tenantId, resourceType } },
      data: { usedValue: BigInt(nextUsed) },
    });

    await tx.usageEvent.create({
      data: {
        tenantId,
        resourceType,
        delta: BigInt(delta),
        idempotencyKey,
      },
    });

    return { used: nextUsed, limit };
  }

  async releaseCapacity(
    tx: TenantTx,
    tenantId: string,
    resourceType: QuotaResourceType,
    delta: number,
    idempotencyKey: string,
  ): Promise<void> {
    if (delta <= 0) return;

    const rows = await tx.$queryRaw<Array<{ used_value: bigint }>>`
      SELECT used_value
      FROM quota_counters
      WHERE tenant_id = ${tenantId}::uuid AND resource_type = ${resourceType}::"QuotaResourceType"
      FOR UPDATE
    `;

    const currentUsed = Number(rows[0]?.used_value ?? 0n);
    const nextUsed = Math.max(0, currentUsed - delta);

    await tx.quotaCounter.update({
      where: { tenantId_resourceType: { tenantId, resourceType } },
      data: { usedValue: BigInt(nextUsed) },
    });

    await tx.usageEvent.create({
      data: {
        tenantId,
        resourceType,
        delta: BigInt(-delta),
        idempotencyKey,
      },
    });
  }

  async getUsageSummary(tenantId: string): Promise<QuotaSummary[]> {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const counters = await tx.quotaCounter.findMany({ where: { tenantId } });
      const counterMap = new Map(counters.map((c) => [c.resourceType, Number(c.usedValue)]));

      const types: QuotaResourceType[] = ['ACTIVE_SEATS', 'ACTIVE_PROJECTS', 'STORAGE_BYTES'];
      const results: QuotaSummary[] = [];
      for (const rt of types) {
        const limit = await this.getEffectiveLimit(tx, tenantId, rt);
        results.push({
          resourceType: rt,
          used: counterMap.get(rt) ?? 0,
          limit,
        });
      }
      return results;
    });
  }

  private async getEffectiveLimit(
    tx: TenantTx,
    tenantId: string,
    resourceType: QuotaResourceType,
  ): Promise<number> {
    const featureMap: Record<QuotaResourceType, string> = {
      ACTIVE_SEATS: 'seats.active',
      ACTIVE_PROJECTS: 'projects.active',
      STORAGE_BYTES: 'storage.bytes',
    };

    const now = new Date();
    const override = await tx.entitlementOverride.findFirst({
      where: {
        tenantId,
        featureCode: featureMap[resourceType],
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: 'desc' },
    });

    if (override && override.limitValue !== null) {
      return override.limitValue;
    }

    const sub = await tx.subscription.findUnique({ where: { tenantId } });
    const planVersion = sub
      ? await tx.planVersion.findUnique({ where: { id: sub.planVersionId } })
      : null;

    if (!planVersion) {
      // Conservative free-tier fallback
      if (resourceType === 'ACTIVE_SEATS') return 5;
      if (resourceType === 'ACTIVE_PROJECTS') return 3;
      return 250 * 1024 * 1024;
    }

    if (resourceType === 'ACTIVE_SEATS') return planVersion.maxSeats;
    if (resourceType === 'ACTIVE_PROJECTS') return planVersion.maxProjects;
    return planVersion.maxStorageMb * 1024 * 1024;
  }
}

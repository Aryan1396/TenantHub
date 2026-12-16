import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { Body, Controller, Delete, Get, HttpStatus, Module, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsArray, IsString, IsUrl, MinLength } from 'class-validator';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import { ErrorCodes, FeatureCodes } from '@tenanthub/contracts';
import {
  RequireEntitlement,
  RequirePermission,
  TenantCtx,
} from '../../common/decorators/auth.decorators.js';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';

const PRIVATE_IP_PATTERNS = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^169\.254\./,
  /^0\./,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
];

export function assertSafeWebhookUrl(rawUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new DomainException(
      ErrorCodes.UNSAFE_EGRESS_BLOCKED,
      'Invalid webhook URL',
      HttpStatus.BAD_REQUEST,
    );
  }

  if (parsed.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
    throw new DomainException(
      ErrorCodes.UNSAFE_EGRESS_BLOCKED,
      'Webhook endpoints must use HTTPS in production',
      HttpStatus.BAD_REQUEST,
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    (isIP(host) && PRIVATE_IP_PATTERNS.some((p) => p.test(host)))
  ) {
    throw new DomainException(
      ErrorCodes.UNSAFE_EGRESS_BLOCKED,
      'Outbound webhooks to private or loopback addresses are blocked',
      HttpStatus.BAD_REQUEST,
    );
  }
}

class CreateApiKeyDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsArray()
  @IsString({ each: true })
  scopes!: string[];
}

class CreateWebhookDto {
  @IsUrl({ require_tld: false })
  url!: string;

  @IsArray()
  @IsString({ each: true })
  events!: string[];
}

@ApiTags('integrations')
@ApiBearerAuth()
@UseGuards(TenantContextGuard)
@Controller('tenants/:tenantId/integrations')
export class IntegrationsController {
  constructor(private readonly prisma: PrismaService) {}

  @RequirePermission(Permissions.INTEGRATION_MANAGE)
  @Get('keys')
  listKeys(@TenantCtx() ctx: RequestTenantContext) {
    return this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.integrationKey.findMany({
        where: { tenantId: ctx.tenantId, revokedAt: null },
        select: {
          id: true,
          name: true,
          keyPrefix: true,
          scopes: true,
          lastUsedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      }),
    );
  }

  @RequirePermission(Permissions.INTEGRATION_MANAGE)
  @Post('keys')
  async createKey(@TenantCtx() ctx: RequestTenantContext, @Body() dto: CreateApiKeyDto) {
    const rawKey = `th_live_${randomBytes(24).toString('hex')}`;
    const keyHash = createHash('sha256').update(rawKey).digest('hex');
    const keyPrefix = rawKey.slice(0, 14);

    const record = await this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.integrationKey.create({
        data: {
          tenantId: ctx.tenantId,
          name: dto.name.trim(),
          keyPrefix,
          keyHash,
          scopes: dto.scopes,
          createdBy: ctx.actorId,
        },
      }),
    );

    return {
      id: record.id,
      name: record.name,
      keyPrefix: record.keyPrefix,
      scopes: record.scopes,
      // Displayed once upon creation
      secretKey: rawKey,
    };
  }

  @RequirePermission(Permissions.INTEGRATION_MANAGE)
  @Delete('keys/:keyId')
  revokeKey(@TenantCtx() ctx: RequestTenantContext, @Param('keyId') keyId: string) {
    return this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.integrationKey.updateMany({
        where: { tenantId: ctx.tenantId, id: keyId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    );
  }

  @RequirePermission(Permissions.INTEGRATION_MANAGE)
  @RequireEntitlement(FeatureCodes.INTEGRATIONS_WEBHOOKS)
  @Get('webhooks')
  listWebhooks(@TenantCtx() ctx: RequestTenantContext) {
    return this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.webhookEndpoint.findMany({
        where: { tenantId: ctx.tenantId },
        select: { id: true, url: true, events: true, active: true, createdAt: true },
      }),
    );
  }

  @RequirePermission(Permissions.INTEGRATION_MANAGE)
  @RequireEntitlement(FeatureCodes.INTEGRATIONS_WEBHOOKS)
  @Post('webhooks')
  async createWebhook(@TenantCtx() ctx: RequestTenantContext, @Body() dto: CreateWebhookDto) {
    assertSafeWebhookUrl(dto.url);
    const signingSecret = `whsec_${randomBytes(24).toString('hex')}`;
    const secretHash = createHash('sha256').update(signingSecret).digest('hex');

    const endpoint = await this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.webhookEndpoint.create({
        data: {
          tenantId: ctx.tenantId,
          url: dto.url,
          secretHash,
          events: dto.events,
        },
      }),
    );

    return {
      id: endpoint.id,
      url: endpoint.url,
      events: endpoint.events,
      signingSecret,
    };
  }
}

@Module({
  controllers: [IntegrationsController],
})
export class IntegrationsModule {}

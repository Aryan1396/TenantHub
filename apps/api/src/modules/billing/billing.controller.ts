import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  type RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsEnum, IsString } from 'class-validator';
import type { Request } from 'express';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import { Public, RequirePermission, TenantCtx } from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { BillingService } from './billing.service.js';

class ChangePlanDto {
  @IsString()
  planCode!: string;

  @IsEnum(['monthly', 'annual'])
  cadence!: 'monthly' | 'annual';
}

@ApiTags('billing')
@Controller()
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Public()
  @Get('plans')
  listPublicPlans() {
    return this.billingService.listPublicPlans();
  }

  @ApiBearerAuth()
  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.BILLING_READ)
  @Get('tenants/:tenantId/billing/subscription')
  getBilling(@TenantCtx() ctx: RequestTenantContext) {
    return this.billingService.getTenantBilling(ctx);
  }

  @ApiBearerAuth()
  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.BILLING_MANAGE)
  @Post('tenants/:tenantId/billing/change-plan')
  changePlan(
    @TenantCtx() ctx: RequestTenantContext,
    @Body() dto: ChangePlanDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.billingService.changePlan(ctx, { ...dto, idempotencyKey });
  }

  @ApiBearerAuth()
  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.BILLING_MANAGE)
  @Post('tenants/:tenantId/billing/cancel')
  cancel(@TenantCtx() ctx: RequestTenantContext) {
    return this.billingService.cancelAtPeriodEnd(ctx);
  }

  @Public()
  @Post('webhooks/:provider')
  handleWebhook(
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-webhook-signature') signature?: string,
  ) {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    return this.billingService.ingestWebhook(provider, rawBody, signature);
  }
}

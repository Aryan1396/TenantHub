import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import { RequirePermission, TenantCtx } from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { QuotasService } from './quotas.service.js';

@ApiTags('usage')
@ApiBearerAuth()
@UseGuards(TenantContextGuard)
@Controller('tenants/:tenantId/usage')
export class QuotasController {
  constructor(private readonly quotasService: QuotasService) {}

  @RequirePermission(Permissions.USAGE_READ)
  @Get()
  getUsage(@TenantCtx() ctx: RequestTenantContext) {
    return this.quotasService.getUsageSummary(ctx.tenantId);
  }
}

import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MinLength } from 'class-validator';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import {
  type AuthenticatedUser,
  CurrentUser,
  RequirePermission,
  TenantCtx,
} from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { TenantsService } from './tenants.service.js';

class CreateTenantDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @MinLength(3)
  slug!: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsString()
  orgType?: string;
}

class UpdateTenantSettingsDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsString()
  primaryColor?: string;
}

class TransferOwnershipDto {
  @IsUUID()
  targetMembershipId!: string;
}

@ApiTags('tenants')
@ApiBearerAuth()
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Post()
  createTenant(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTenantDto) {
    return this.tenantsService.createTenant(user.userId, dto);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.TENANT_READ)
  @Get(':tenantId')
  getTenantOverview(@TenantCtx() ctx: RequestTenantContext) {
    return this.tenantsService.getTenantOverview(ctx);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.TENANT_SETTINGS_UPDATE)
  @Patch(':tenantId/settings')
  updateSettings(
    @TenantCtx() ctx: RequestTenantContext,
    @Body() dto: UpdateTenantSettingsDto,
  ) {
    return this.tenantsService.updateSettings(ctx, dto);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.TENANT_OWNERSHIP_TRANSFER)
  @Post(':tenantId/ownership')
  transferOwnership(
    @TenantCtx() ctx: RequestTenantContext,
    @Body() dto: TransferOwnershipDto,
  ) {
    return this.tenantsService.transferOwnership(ctx, dto.targetMembershipId);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.TENANT_DELETE_REQUEST)
  @Post(':tenantId/delete-request')
  requestDeletion(@TenantCtx() ctx: RequestTenantContext) {
    return this.tenantsService.requestDeletion(ctx);
  }
}

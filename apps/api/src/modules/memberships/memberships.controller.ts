import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsArray, IsEmail, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';
import {
  ALL_PERMISSIONS,
  Permissions,
  type PermissionCode,
  type RequestTenantContext,
} from '@tenanthub/authorization';
import { FeatureCodes } from '@tenanthub/contracts';
import {
  type AuthenticatedUser,
  CurrentUser,
  RequireEntitlement,
  RequirePermission,
  TenantCtx,
} from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { MembershipsService } from './memberships.service.js';

class AssignRoleDto {
  @IsUUID()
  roleId!: string;
}

class CreateInvitationDto {
  @IsEmail()
  email!: string;

  @IsUUID()
  roleId!: string;
}

class AcceptInvitationDto {
  @IsString()
  token!: string;
}

class CreateCustomRoleDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsArray()
  @IsString({ each: true })
  permissions!: PermissionCode[];
}

@ApiTags('memberships')
@ApiBearerAuth()
@Controller()
export class MembershipsController {
  constructor(private readonly membershipsService: MembershipsService) {}

  @Post('invitations/accept')
  acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AcceptInvitationDto,
  ) {
    return this.membershipsService.acceptInvitation(user.userId, user.email, dto.token);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.MEMBER_READ)
  @Get('tenants/:tenantId/members')
  listMembers(@TenantCtx() ctx: RequestTenantContext, @Query('search') search?: string) {
    return this.membershipsService.listMembers(ctx, search);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.MEMBER_ROLE_ASSIGN)
  @Patch('tenants/:tenantId/members/:membershipId/role')
  assignRole(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('membershipId') membershipId: string,
    @Body() dto: AssignRoleDto,
  ) {
    return this.membershipsService.assignRole(ctx, membershipId, dto.roleId);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.MEMBER_REMOVE)
  @Delete('tenants/:tenantId/members/:membershipId')
  removeMember(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('membershipId') membershipId: string,
  ) {
    return this.membershipsService.removeMember(ctx, membershipId);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.MEMBER_READ)
  @Get('tenants/:tenantId/invitations')
  listInvitations(@TenantCtx() ctx: RequestTenantContext) {
    return this.membershipsService.listInvitations(ctx);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.MEMBER_INVITE)
  @Post('tenants/:tenantId/invitations')
  createInvitation(
    @TenantCtx() ctx: RequestTenantContext,
    @Body() dto: CreateInvitationDto,
  ) {
    return this.membershipsService.createInvitation(ctx, dto);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.MEMBER_INVITE)
  @Delete('tenants/:tenantId/invitations/:invitationId')
  revokeInvitation(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('invitationId') invitationId: string,
  ) {
    return this.membershipsService.revokeInvitation(ctx, invitationId);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.ROLE_READ)
  @Get('tenants/:tenantId/roles')
  listRoles(@TenantCtx() ctx: RequestTenantContext) {
    return this.membershipsService.listRoles(ctx);
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.ROLE_READ)
  @Get('tenants/:tenantId/permissions')
  listPermissionCatalog() {
    return ALL_PERMISSIONS;
  }

  @UseGuards(TenantContextGuard)
  @RequirePermission(Permissions.ROLE_CREATE)
  @RequireEntitlement(FeatureCodes.ROLES_CUSTOM)
  @Post('tenants/:tenantId/roles')
  createCustomRole(
    @TenantCtx() ctx: RequestTenantContext,
    @Body() dto: CreateCustomRoleDto,
  ) {
    return this.membershipsService.createCustomRole(ctx, dto);
  }
}

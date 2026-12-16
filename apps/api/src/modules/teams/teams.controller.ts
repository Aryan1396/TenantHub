import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import { RequirePermission, TenantCtx } from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { TeamsService } from './teams.service.js';

class CreateTeamDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

class AddTeamMemberDto {
  @IsUUID()
  membershipId!: string;

  @IsOptional()
  @IsBoolean()
  isManager?: boolean;
}

@ApiTags('teams')
@ApiBearerAuth()
@UseGuards(TenantContextGuard)
@Controller('tenants/:tenantId/teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @RequirePermission(Permissions.TEAM_READ)
  @Get()
  listTeams(@TenantCtx() ctx: RequestTenantContext) {
    return this.teamsService.listTeams(ctx);
  }

  @RequirePermission(Permissions.TEAM_CREATE)
  @Post()
  createTeam(@TenantCtx() ctx: RequestTenantContext, @Body() dto: CreateTeamDto) {
    return this.teamsService.createTeam(ctx, dto);
  }

  @RequirePermission(Permissions.TEAM_MEMBER_MANAGE)
  @Post(':teamId/members')
  addMember(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('teamId') teamId: string,
    @Body() dto: AddTeamMemberDto,
  ) {
    return this.teamsService.addTeamMember(ctx, teamId, dto);
  }

  @RequirePermission(Permissions.TEAM_MEMBER_MANAGE)
  @Delete(':teamId/members/:membershipId')
  removeMember(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('teamId') teamId: string,
    @Param('membershipId') membershipId: string,
  ) {
    return this.teamsService.removeTeamMember(ctx, teamId, membershipId);
  }
}

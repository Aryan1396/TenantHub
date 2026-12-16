import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import { RequirePermission, TenantCtx } from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { ProjectsService } from './projects.service.js';

class CreateProjectDto {
  @IsString()
  @MinLength(2)
  key!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(['PUBLIC', 'PRIVATE'])
  visibility?: 'PUBLIC' | 'PRIVATE';

  @IsOptional()
  @IsUUID()
  teamId?: string;

  @IsOptional()
  @IsEnum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
}

class AddProjectMemberDto {
  @IsUUID()
  membershipId!: string;

  @IsOptional()
  @IsBoolean()
  canManage?: boolean;
}

@ApiTags('projects')
@ApiBearerAuth()
@UseGuards(TenantContextGuard)
@Controller('tenants/:tenantId/projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @RequirePermission(Permissions.PROJECT_READ)
  @Get()
  listProjects(
    @TenantCtx() ctx: RequestTenantContext,
    @Query('status') status?: 'ACTIVE' | 'ARCHIVED',
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.projectsService.listProjects(ctx, {
      status,
      search,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @RequirePermission(Permissions.PROJECT_READ)
  @Get(':projectId')
  getProject(@TenantCtx() ctx: RequestTenantContext, @Param('projectId') projectId: string) {
    return this.projectsService.getProject(ctx, projectId);
  }

  @RequirePermission(Permissions.PROJECT_CREATE)
  @Post()
  createProject(
    @TenantCtx() ctx: RequestTenantContext,
    @Body() dto: CreateProjectDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.projectsService.createProject(ctx, { ...dto, idempotencyKey });
  }

  @RequirePermission(Permissions.PROJECT_ARCHIVE)
  @Post(':projectId/archive')
  archiveProject(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('projectId') projectId: string,
  ) {
    return this.projectsService.archiveProject(ctx, projectId);
  }

  @RequirePermission(Permissions.PROJECT_ARCHIVE)
  @Post(':projectId/restore')
  restoreProject(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('projectId') projectId: string,
  ) {
    return this.projectsService.restoreProject(ctx, projectId);
  }

  @RequirePermission(Permissions.PROJECT_MEMBER_MANAGE)
  @Post(':projectId/members')
  addMember(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('projectId') projectId: string,
    @Body() dto: AddProjectMemberDto,
  ) {
    return this.projectsService.addProjectMember(ctx, projectId, dto);
  }
}

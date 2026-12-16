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
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
} from 'class-validator';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import { RequirePermission, TenantCtx } from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { TasksService } from './tasks.service.js';

class CreateTaskDto {
  @IsString()
  @MinLength(1)
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsUUID()
  statusId?: string;

  @IsOptional()
  @IsEnum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

  @IsOptional()
  @IsString()
  dueDate?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  assigneeIds?: string[];
}

class UpdateTaskDto {
  @IsInt()
  @Min(1)
  version!: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

  @IsOptional()
  @IsString()
  dueDate?: string | null;
}

class MoveTaskDto {
  @IsUUID()
  statusId!: string;

  @IsNumber()
  position!: number;

  @IsInt()
  @Min(1)
  version!: number;
}

class CreateCommentDto {
  @IsString()
  @MinLength(1)
  body!: string;
}

@ApiTags('tasks')
@ApiBearerAuth()
@UseGuards(TenantContextGuard)
@Controller('tenants/:tenantId')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @RequirePermission(Permissions.TASK_READ)
  @Get('my-work')
  getMyWork(@TenantCtx() ctx: RequestTenantContext) {
    return this.tasksService.getMyWork(ctx);
  }

  @RequirePermission(Permissions.TASK_READ)
  @Get('projects/:projectId/tasks')
  listProjectTasks(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('projectId') projectId: string,
    @Query('statusId') statusId?: string,
    @Query('priority') priority?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.tasksService.listProjectTasks(ctx, projectId, {
      statusId,
      priority,
      search,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @RequirePermission(Permissions.TASK_CREATE)
  @Post('projects/:projectId/tasks')
  createTask(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('projectId') projectId: string,
    @Body() dto: CreateTaskDto,
  ) {
    return this.tasksService.createTask(ctx, projectId, dto);
  }

  @RequirePermission(Permissions.TASK_UPDATE)
  @Patch('tasks/:taskId')
  updateTask(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('taskId') taskId: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasksService.updateTask(ctx, taskId, dto);
  }

  @RequirePermission(Permissions.TASK_MOVE)
  @Post('tasks/:taskId/move')
  moveTask(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('taskId') taskId: string,
    @Body() dto: MoveTaskDto,
  ) {
    return this.tasksService.moveTask(ctx, taskId, dto);
  }

  @RequirePermission(Permissions.COMMENT_READ)
  @Get('tasks/:taskId/comments')
  listComments(@TenantCtx() ctx: RequestTenantContext, @Param('taskId') taskId: string) {
    return this.tasksService.listComments(ctx, taskId);
  }

  @RequirePermission(Permissions.COMMENT_CREATE)
  @Post('tasks/:taskId/comments')
  addComment(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('taskId') taskId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.tasksService.addComment(ctx, taskId, dto.body);
  }

  @RequirePermission(Permissions.TASK_DELETE)
  @Delete('tasks/:taskId')
  deleteTask(@TenantCtx() ctx: RequestTenantContext, @Param('taskId') taskId: string) {
    return this.tasksService.softDeleteTask(ctx, taskId);
  }
}

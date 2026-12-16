import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import { RequirePermission, TenantCtx } from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { StorageService } from './storage.service.js';

class CreateUploadIntentDto {
  @IsUUID()
  projectId!: string;

  @IsOptional()
  @IsUUID()
  taskId?: string;

  @IsString()
  fileName!: string;

  @IsString()
  mimeType!: string;

  @IsInt()
  @Min(1)
  sizeBytes!: number;
}

class FinalizeUploadDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  actualSizeBytes?: number;
}

@ApiTags('files')
@ApiBearerAuth()
@UseGuards(TenantContextGuard)
@Controller('tenants/:tenantId/files')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @RequirePermission(Permissions.FILE_READ)
  @Get()
  listFiles(@TenantCtx() ctx: RequestTenantContext, @Query('projectId') projectId?: string) {
    return this.storageService.listAttachments(ctx, projectId);
  }

  @RequirePermission(Permissions.FILE_UPLOAD)
  @Post('upload-intents')
  createIntent(@TenantCtx() ctx: RequestTenantContext, @Body() dto: CreateUploadIntentDto) {
    return this.storageService.createUploadIntent(ctx, dto);
  }

  @RequirePermission(Permissions.FILE_UPLOAD)
  @Post('upload-intents/:intentId/finalize')
  finalize(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('intentId') intentId: string,
    @Body() dto: FinalizeUploadDto,
  ) {
    return this.storageService.finalizeUpload(ctx, intentId, dto.actualSizeBytes);
  }

  @RequirePermission(Permissions.FILE_DELETE)
  @Delete(':attachmentId')
  deleteFile(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('attachmentId') attachmentId: string,
  ) {
    return this.storageService.deleteAttachment(ctx, attachmentId);
  }
}

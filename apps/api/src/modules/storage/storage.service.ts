import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import { ErrorCodes } from '@tenanthub/contracts';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import { QuotasService } from '../quotas/quotas.service.js';

const BLOCKED_EXTENSIONS = new Set(['.exe', '.bat', '.cmd', '.sh', '.msi', '.dll', '.js', '.html', '.svg']);
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

@Injectable()
export class StorageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
    private readonly quotas: QuotasService,
  ) {}

  async createUploadIntent(
    ctx: RequestTenantContext,
    input: {
      projectId: string;
      taskId?: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
    },
  ) {
    if (input.sizeBytes <= 0 || input.sizeBytes > MAX_FILE_SIZE_BYTES) {
      throw new DomainException(
        ErrorCodes.VALIDATION_ERROR,
        `File size must be between 1 byte and ${MAX_FILE_SIZE_BYTES} bytes`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const ext = input.fileName.slice(input.fileName.lastIndexOf('.')).toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext)) {
      throw new DomainException(
        ErrorCodes.UNSAFE_FILE_TYPE,
        `File extension "${ext}" is not permitted`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const fileId = randomUUID();
    const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storageKey = `${ctx.tenantId}/${input.projectId}/${fileId}-${safeName}`;

    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      await this.projectsService.assertProjectAccess(
        tx,
        ctx,
        input.projectId,
        Permissions.FILE_UPLOAD,
      );

      await this.quotas.reserveCapacity(
        tx,
        ctx.tenantId,
        'STORAGE_BYTES',
        input.sizeBytes,
        `upload_intent:${fileId}`,
      );

      const intent = await tx.uploadIntent.create({
        data: {
          id: fileId,
          tenantId: ctx.tenantId,
          projectId: input.projectId,
          taskId: input.taskId,
          uploaderId: ctx.actorId,
          storageKey,
          fileName: safeName,
          mimeType: input.mimeType,
          reservedBytes: BigInt(input.sizeBytes),
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });

      return {
        intentId: intent.id,
        storageKey: intent.storageKey,
        reservedBytes: Number(intent.reservedBytes),
        expiresAt: intent.expiresAt,
      };
    });
  }

  async finalizeUpload(
    ctx: RequestTenantContext,
    intentId: string,
    actualSizeBytes?: number,
  ) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const intent = await tx.uploadIntent.findUnique({ where: { id: intentId } });
      if (!intent || intent.tenantId !== ctx.tenantId) {
        throw new DomainException(
          ErrorCodes.NOT_FOUND,
          'Upload intent not found',
          HttpStatus.NOT_FOUND,
        );
      }

      if (intent.finalized) {
        return tx.attachment.findUnique({ where: { storageKey: intent.storageKey } });
      }

      await this.projectsService.assertProjectAccess(
        tx,
        ctx,
        intent.projectId,
        Permissions.FILE_UPLOAD,
      );

      const finalBytes = actualSizeBytes ?? Number(intent.reservedBytes);
      if (finalBytes > Number(intent.reservedBytes)) {
        throw new DomainException(
          ErrorCodes.VALIDATION_ERROR,
          'Uploaded object exceeds reserved byte quota',
          HttpStatus.BAD_REQUEST,
        );
      }

      await tx.uploadIntent.update({
        where: { id: intent.id },
        data: { finalized: true },
      });

      return tx.attachment.create({
        data: {
          tenantId: ctx.tenantId,
          projectId: intent.projectId,
          taskId: intent.taskId,
          uploaderId: ctx.actorId,
          storageKey: intent.storageKey,
          fileName: intent.fileName,
          mimeType: intent.mimeType,
          sizeBytes: BigInt(finalBytes),
        },
      });
    });
  }

  async listAttachments(ctx: RequestTenantContext, projectId?: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      if (projectId) {
        await this.projectsService.assertProjectAccess(
          tx,
          ctx,
          projectId,
          Permissions.FILE_READ,
        );
      }
      const rows = await tx.attachment.findMany({
        where: {
          tenantId: ctx.tenantId,
          ...(projectId ? { projectId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return rows.map((r) => ({ ...r, sizeBytes: Number(r.sizeBytes) }));
    });
  }

  async deleteAttachment(ctx: RequestTenantContext, attachmentId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const att = await tx.attachment.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: attachmentId } },
      });
      if (!att) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'File not found', HttpStatus.NOT_FOUND);
      }
      await this.projectsService.assertProjectAccess(
        tx,
        ctx,
        att.projectId,
        Permissions.FILE_DELETE,
      );

      await tx.attachment.delete({ where: { id: att.id } });
      await this.quotas.releaseCapacity(
        tx,
        ctx.tenantId,
        'STORAGE_BYTES',
        Number(att.sizeBytes),
        `file_delete:${att.id}`,
      );
      return { deleted: true };
    });
  }
}

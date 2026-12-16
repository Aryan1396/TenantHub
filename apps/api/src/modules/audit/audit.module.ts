import { Body, Controller, Get, Module, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import {
  BuiltInRoleSlugs,
  Permissions,
  type RequestTenantContext,
} from '@tenanthub/authorization';
import { FeatureCodes } from '@tenanthub/contracts';
import {
  RequireEntitlement,
  RequirePermission,
  TenantCtx,
} from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';

/**
 * Prevents CSV formula injection (Excel/Sheets evaluating leading =, +, -, @, \t, \r).
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmed = raw.replace(/[\r\n]+/g, ' ');
  const neutralized = /^[=+\-@\t]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

class CreateExportDto {
  @IsString()
  exportType!: string;
}

@ApiTags('audit-reports')
@ApiBearerAuth()
@UseGuards(TenantContextGuard)
@Controller('tenants/:tenantId')
export class AuditReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @RequirePermission(Permissions.AUDIT_READ)
  @Get('audit')
  async listAuditLogs(
    @TenantCtx() ctx: RequestTenantContext,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '30',
  ) {
    const p = Math.max(1, Number(page));
    const ps = Math.min(100, Math.max(1, Number(pageSize)));
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const [items, total] = await Promise.all([
        tx.tenantAuditLog.findMany({
          where: { tenantId: ctx.tenantId },
          orderBy: { createdAt: 'desc' },
          skip: (p - 1) * ps,
          take: ps,
        }),
        tx.tenantAuditLog.count({ where: { tenantId: ctx.tenantId } }),
      ]);
      return { items, page: p, pageSize: ps, total, totalPages: Math.ceil(total / ps) };
    });
  }

  @RequirePermission(Permissions.TENANT_READ)
  @Get('reports/summary')
  async getDashboardSummary(@TenantCtx() ctx: RequestTenantContext) {
    const isOwner = ctx.roleSlugs.includes(BuiltInRoleSlugs.OWNER);
    const now = new Date();

    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const projectVisibilityWhere = isOwner
        ? {}
        : {
            OR: [
              { visibility: 'PUBLIC' as const },
              { members: { some: { membershipId: ctx.membershipId } } },
            ],
          };

      const [activeProjects, totalTasks, completedTasks, overdueTasks, activeMembers, recentActivity] =
        await Promise.all([
          tx.project.count({
            where: { tenantId: ctx.tenantId, status: 'ACTIVE', ...projectVisibilityWhere },
          }),
          tx.task.count({
            where: {
              tenantId: ctx.tenantId,
              deletedAt: null,
              project: projectVisibilityWhere,
            },
          }),
          tx.task.count({
            where: {
              tenantId: ctx.tenantId,
              deletedAt: null,
              status: { isDone: true },
              project: projectVisibilityWhere,
            },
          }),
          tx.task.count({
            where: {
              tenantId: ctx.tenantId,
              deletedAt: null,
              dueDate: { lt: now },
              status: { isDone: false },
              project: projectVisibilityWhere,
            },
          }),
          tx.tenantMembership.count({
            where: { tenantId: ctx.tenantId, state: 'ACTIVE' },
          }),
          tx.tenantAuditLog.findMany({
            where: { tenantId: ctx.tenantId },
            orderBy: { createdAt: 'desc' },
            take: 10,
          }),
        ]);

      return {
        activeProjects,
        totalTasks,
        completedTasks,
        overdueTasks,
        activeMembers,
        recentActivity,
      };
    });
  }

  @RequirePermission(Permissions.EXPORT_CREATE)
  @RequireEntitlement(FeatureCodes.EXPORTS_CSV)
  @Post('exports')
  async createExport(@TenantCtx() ctx: RequestTenantContext, @Body() dto: CreateExportDto) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const job = await tx.exportJob.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          exportType: dto.exportType,
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: ctx.tenantId,
          eventType: 'export.requested',
          payload: {
            tenantId: ctx.tenantId,
            exportJobId: job.id,
            actorId: ctx.actorId,
            exportType: dto.exportType,
          },
        },
      });

      return job;
    });
  }

  @RequirePermission(Permissions.EXPORT_CREATE)
  @Get('exports')
  async listExports(@TenantCtx() ctx: RequestTenantContext) {
    return this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.exportJob.findMany({
        where: { tenantId: ctx.tenantId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    );
  }
}

@Module({
  controllers: [AuditReportsController],
})
export class AuditReportsModule {}

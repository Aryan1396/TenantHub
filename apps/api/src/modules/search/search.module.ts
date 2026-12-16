import { Controller, Get, Module, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  BuiltInRoleSlugs,
  Permissions,
  type RequestTenantContext,
} from '@tenanthub/authorization';
import { RequirePermission, TenantCtx } from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';

@ApiTags('search')
@ApiBearerAuth()
@UseGuards(TenantContextGuard)
@Controller('tenants/:tenantId/search')
export class SearchController {
  constructor(private readonly prisma: PrismaService) {}

  @RequirePermission(Permissions.TASK_READ)
  @Get()
  async search(@TenantCtx() ctx: RequestTenantContext, @Query('q') q = '') {
    const query = q.trim();
    if (!query) {
      return { projects: [], tasks: [] };
    }

    const isOwner = ctx.roleSlugs.includes(BuiltInRoleSlugs.OWNER);

    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const visibilityFilter = isOwner
        ? {}
        : {
            OR: [
              { visibility: 'PUBLIC' as const },
              { members: { some: { membershipId: ctx.membershipId } } },
            ],
          };

      const [projects, tasks] = await Promise.all([
        tx.project.findMany({
          where: {
            tenantId: ctx.tenantId,
            ...visibilityFilter,
            OR: [
              { name: { contains: query, mode: 'insensitive' } },
              { key: { contains: query, mode: 'insensitive' } },
            ],
          },
          select: { id: true, key: true, name: true, visibility: true, status: true },
          take: 10,
        }),
        tx.task.findMany({
          where: {
            tenantId: ctx.tenantId,
            deletedAt: null,
            ...(!isOwner
              ? {
                  project: {
                    OR: [
                      { visibility: 'PUBLIC' },
                      { members: { some: { membershipId: ctx.membershipId } } },
                    ],
                  },
                }
              : {}),
            OR: [
              { title: { contains: query, mode: 'insensitive' } },
              { key: { contains: query, mode: 'insensitive' } },
            ],
          },
          select: {
            id: true,
            key: true,
            title: true,
            priority: true,
            project: { select: { id: true, key: true, name: true } },
          },
          take: 20,
        }),
      ]);

      return { projects, tasks };
    });
  }
}

@Module({
  controllers: [SearchController],
})
export class SearchModule {}

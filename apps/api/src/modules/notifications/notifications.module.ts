import { Controller, Get, Module, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permissions, type RequestTenantContext } from '@tenanthub/authorization';
import { RequirePermission, TenantCtx } from '../../common/decorators/auth.decorators.js';
import { TenantContextGuard } from '../../common/guards/tenant-context.guard.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';

@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(TenantContextGuard)
@Controller('tenants/:tenantId/notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @RequirePermission(Permissions.TENANT_READ)
  @Get()
  async listNotifications(@TenantCtx() ctx: RequestTenantContext) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const [items, unreadCount] = await Promise.all([
        tx.notification.findMany({
          where: { tenantId: ctx.tenantId, userId: ctx.actorId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.notification.count({
          where: { tenantId: ctx.tenantId, userId: ctx.actorId, readAt: null },
        }),
      ]);
      return { items, unreadCount };
    });
  }

  @RequirePermission(Permissions.TENANT_READ)
  @Post(':notificationId/read')
  async markRead(
    @TenantCtx() ctx: RequestTenantContext,
    @Param('notificationId') notificationId: string,
  ) {
    return this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.notification.updateMany({
        where: { tenantId: ctx.tenantId, id: notificationId, userId: ctx.actorId },
        data: { readAt: new Date() },
      }),
    );
  }
}

@Module({
  controllers: [NotificationsController],
})
export class NotificationsModule {}

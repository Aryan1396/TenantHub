import {
  Body,
  type CanActivate,
  Controller,
  type ExecutionContext,
  Get,
  HttpStatus,
  Injectable,
  Module,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';
import { ErrorCodes } from '@tenanthub/contracts';
import { type AuthenticatedUser, CurrentUser } from '../../common/decorators/auth.decorators.js';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    if (!req.user) {
      throw new DomainException(
        ErrorCodes.UNAUTHORIZED,
        'Authentication required',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const assignment = await this.prisma.withGlobal((tx) =>
      tx.platformRoleAssignment.findFirst({
        where: { userId: req.user!.userId, role: 'PLATFORM_ADMIN' },
      }),
    );

    if (!assignment) {
      throw new DomainException(
        ErrorCodes.FORBIDDEN,
        'Platform administrator privileges required',
        HttpStatus.FORBIDDEN,
      );
    }

    return true;
  }
}

class SupportAccessDto {
  @IsString()
  caseRef!: string;

  @IsString()
  @MinLength(5)
  reason!: string;
}

class SuspendReasonDto {
  @IsString()
  @MinLength(5)
  reason!: string;
}

@ApiTags('platform')
@ApiBearerAuth()
@UseGuards(PlatformAdminGuard)
@Controller('platform')
export class PlatformController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('overview')
  async getOverview() {
    return this.prisma.withGlobal(async (tx) => {
      const [totalTenants, activeTenants, suspendedTenants, totalUsers, billingIncidents] =
        await Promise.all([
          tx.tenant.count(),
          tx.tenant.count({ where: { lifecycle: 'ACTIVE' } }),
          tx.tenant.count({ where: { lifecycle: 'SUSPENDED' } }),
          tx.user.count(),
          tx.webhookInboxEvent.count({
            where: { OR: [{ quarantined: true }, { status: 'FAILED' }] },
          }),
        ]);
      return { totalTenants, activeTenants, suspendedTenants, totalUsers, billingIncidents };
    });
  }

  @Get('tenants')
  listTenants() {
    return this.prisma.withGlobal((tx) =>
      tx.tenant.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    );
  }

  @Get('billing-incidents')
  listBillingIncidents() {
    return this.prisma.withGlobal((tx) =>
      tx.webhookInboxEvent.findMany({
        where: { OR: [{ quarantined: true }, { status: 'FAILED' }] },
        orderBy: { receivedAt: 'desc' },
        take: 50,
      }),
    );
  }

  @Get('audit')
  listPlatformAudit() {
    return this.prisma.withGlobal((tx) =>
      tx.platformAuditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    );
  }

  @Post('tenants/:tenantId/suspend')
  async suspendTenant(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body() dto: SuspendReasonDto,
  ) {
    return this.prisma.withGlobal(async (tx) => {
      const updated = await tx.tenant.update({
        where: { id: tenantId },
        data: { lifecycle: 'SUSPENDED' },
      });
      await tx.platformAuditLog.create({
        data: {
          actorId: user.userId,
          targetTenant: tenantId,
          action: 'platform.tenant.suspended',
          reason: dto.reason,
        },
      });
      return updated;
    });
  }

  @Post('tenants/:tenantId/resume')
  async resumeTenant(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
  ) {
    return this.prisma.withGlobal(async (tx) => {
      const updated = await tx.tenant.update({
        where: { id: tenantId },
        data: { lifecycle: 'ACTIVE' },
      });
      await tx.platformAuditLog.create({
        data: {
          actorId: user.userId,
          targetTenant: tenantId,
          action: 'platform.tenant.resumed',
        },
      });
      return updated;
    });
  }

  /**
   * Scoped, time-limited, audited support grant. Does NOT grant generic RLS bypass.
   */
  @Post('tenants/:tenantId/support-access')
  async createSupportGrant(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body() dto: SupportAccessDto,
  ) {
    return this.prisma.withGlobal(async (tx) => {
      const grant = await tx.supportAccessGrant.create({
        data: {
          actorId: user.userId,
          tenantId,
          caseRef: dto.caseRef,
          reason: dto.reason,
          readOnly: true,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour max
        },
      });
      await tx.platformAuditLog.create({
        data: {
          actorId: user.userId,
          targetTenant: tenantId,
          action: 'platform.support_access.granted',
          reason: dto.reason,
          metadata: { caseRef: dto.caseRef, grantId: grant.id },
        },
      });
      return grant;
    });
  }
}

@Module({
  controllers: [PlatformController],
  providers: [PlatformAdminGuard],
})
export class PlatformModule {}

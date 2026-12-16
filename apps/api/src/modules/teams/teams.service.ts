import { HttpStatus, Injectable } from '@nestjs/common';
import type { RequestTenantContext } from '@tenanthub/authorization';
import { ErrorCodes } from '@tenanthub/contracts';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';

@Injectable()
export class TeamsService {
  constructor(private readonly prisma: PrismaService) {}

  async listTeams(ctx: RequestTenantContext) {
    return this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.team.findMany({
        where: { tenantId: ctx.tenantId, archived: false },
        include: {
          members: {
            include: {
              membership: {
                include: { user: { select: { id: true, name: true, email: true } } },
              },
            },
          },
          _count: { select: { projects: true } },
        },
        orderBy: { name: 'asc' },
      }),
    );
  }

  async createTeam(ctx: RequestTenantContext, input: { name: string; description?: string }) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const existing = await tx.team.findUnique({
        where: { tenantId_name: { tenantId: ctx.tenantId, name: input.name.trim() } },
      });
      if (existing) {
        throw new DomainException(
          ErrorCodes.CONFLICT,
          'A team with this name already exists',
          HttpStatus.CONFLICT,
        );
      }

      return tx.team.create({
        data: {
          tenantId: ctx.tenantId,
          name: input.name.trim(),
          description: input.description,
        },
      });
    });
  }

  async addTeamMember(
    ctx: RequestTenantContext,
    teamId: string,
    input: { membershipId: string; isManager?: boolean },
  ) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const member = await tx.tenantMembership.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: input.membershipId } },
      });
      if (!member || member.state !== 'ACTIVE') {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Member not found', HttpStatus.NOT_FOUND);
      }

      return tx.teamMember.upsert({
        where: {
          tenantId_teamId_membershipId: {
            tenantId: ctx.tenantId,
            teamId,
            membershipId: input.membershipId,
          },
        },
        update: { isManager: input.isManager ?? false },
        create: {
          tenantId: ctx.tenantId,
          teamId,
          membershipId: input.membershipId,
          isManager: input.isManager ?? false,
        },
      });
    });
  }

  async removeTeamMember(ctx: RequestTenantContext, teamId: string, membershipId: string) {
    return this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.teamMember.deleteMany({
        where: { tenantId: ctx.tenantId, teamId, membershipId },
      }),
    );
  }
}

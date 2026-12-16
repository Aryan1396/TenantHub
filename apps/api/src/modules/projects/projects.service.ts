import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BuiltInRoleSlugs,
  evaluatePermission,
  Permissions,
  type PermissionCode,
  type RequestTenantContext,
} from '@tenanthub/authorization';
import { ErrorCodes } from '@tenanthub/contracts';
import type { TenantTx } from '@tenanthub/database';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { QuotasService } from '../quotas/quotas.service.js';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quotas: QuotasService,
  ) {}

  async listProjects(
    ctx: RequestTenantContext,
    query: { status?: 'ACTIVE' | 'ARCHIVED'; search?: string; page?: number; pageSize?: number },
  ) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
    const isOwner = ctx.roleSlugs.includes(BuiltInRoleSlugs.OWNER);

    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const where = {
        tenantId: ctx.tenantId,
        status: query.status ?? 'ACTIVE',
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' as const } },
                { key: { contains: query.search, mode: 'insensitive' as const } },
              ],
            }
          : {}),
        // Filter private projects at query time unless actor is owner or explicit project member
        ...(!isOwner
          ? {
              OR: [
                { visibility: 'PUBLIC' as const },
                { members: { some: { membershipId: ctx.membershipId } } },
              ],
            }
          : {}),
      };

      const [items, total] = await Promise.all([
        tx.project.findMany({
          where,
          include: {
            team: { select: { id: true, name: true } },
            _count: { select: { tasks: true, members: true } },
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.project.count({ where }),
      ]);

      return {
        items,
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      };
    });
  }

  /**
   * Loads a project and verifies both tenant scope and private project visibility.
   * Returns indistinguishable 404 for unknown or unauthorized private projects.
   */
  async assertProjectAccess(
    tx: TenantTx,
    ctx: RequestTenantContext,
    projectId: string,
    permission: PermissionCode,
  ) {
    const project = await tx.project.findUnique({
      where: { tenantId_id: { tenantId: ctx.tenantId, id: projectId } },
      include: {
        members: {
          where: { membershipId: ctx.membershipId },
          select: { id: true, canManage: true },
        },
      },
    });

    if (!project) {
      throw new DomainException(ErrorCodes.NOT_FOUND, 'Project not found', HttpStatus.NOT_FOUND);
    }

    const decision = evaluatePermission(ctx, permission, {
      tenantId: project.tenantId,
      projectVisibility: project.visibility,
      isProjectMember: project.members.length > 0,
    });

    if (!decision.allowed) {
      // Hide existence of private projects from non-members
      if (project.visibility === 'PRIVATE' && project.members.length === 0) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Project not found', HttpStatus.NOT_FOUND);
      }
      throw new DomainException(
        ErrorCodes.PERMISSION_DENIED,
        decision.reason ?? 'Permission denied',
        HttpStatus.FORBIDDEN,
      );
    }

    return project;
  }

  async getProject(ctx: RequestTenantContext, projectId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const project = await this.assertProjectAccess(
        tx,
        ctx,
        projectId,
        Permissions.PROJECT_READ,
      );
      const [statuses, members] = await Promise.all([
        tx.projectStatus.findMany({
          where: { tenantId: ctx.tenantId, projectId: project.id },
          orderBy: { position: 'asc' },
        }),
        tx.projectMember.findMany({
          where: { tenantId: ctx.tenantId, projectId: project.id },
          include: {
            membership: {
              include: { user: { select: { id: true, name: true, email: true } } },
            },
          },
        }),
      ]);

      return { ...project, statuses, members };
    });
  }

  async createProject(
    ctx: RequestTenantContext,
    input: {
      key: string;
      name: string;
      description?: string;
      visibility?: 'PUBLIC' | 'PRIVATE';
      teamId?: string;
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
      idempotencyKey?: string;
    },
  ) {
    const key = input.key.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(key)) {
      throw new DomainException(
        ErrorCodes.VALIDATION_ERROR,
        'Project key must be 2-10 uppercase alphanumeric characters starting with a letter',
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const existing = await tx.project.findUnique({
        where: { tenantId_key: { tenantId: ctx.tenantId, key } },
      });
      if (existing) {
        throw new DomainException(
          ErrorCodes.CONFLICT,
          `Project key "${key}" already exists in this workspace`,
          HttpStatus.CONFLICT,
        );
      }

      // Reserve strict active project quota under FOR UPDATE lock
      await this.quotas.reserveCapacity(
        tx,
        ctx.tenantId,
        'ACTIVE_PROJECTS',
        1,
        input.idempotencyKey ?? `project_create:${randomUUID()}`,
      );

      const project = await tx.project.create({
        data: {
          tenantId: ctx.tenantId,
          key,
          name: input.name.trim(),
          description: input.description,
          visibility: input.visibility ?? 'PUBLIC',
          teamId: input.teamId,
          priority: input.priority ?? 'MEDIUM',
          createdById: ctx.actorId,
        },
      });

      await tx.projectMember.create({
        data: {
          tenantId: ctx.tenantId,
          projectId: project.id,
          membershipId: ctx.membershipId,
          canManage: true,
        },
      });

      const defaultStatuses = ['Backlog', 'Ready', 'In Progress', 'Review', 'Done'];
      await tx.projectStatus.createMany({
        data: defaultStatuses.map((name, idx) => ({
          tenantId: ctx.tenantId,
          projectId: project.id,
          name,
          position: idx,
          isDone: name === 'Done',
        })),
      });

      await tx.tenantAuditLog.create({
        data: {
          tenantId: ctx.tenantId,
          actorId: ctx.actorId,
          action: 'project.created',
          resourceType: 'project',
          resourceId: project.id,
          correlationId: ctx.requestId,
          metadata: { key: project.key, visibility: project.visibility },
        },
      });

      return project;
    });
  }

  async archiveProject(ctx: RequestTenantContext, projectId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const project = await this.assertProjectAccess(
        tx,
        ctx,
        projectId,
        Permissions.PROJECT_ARCHIVE,
      );
      if (project.status === 'ARCHIVED') {
        return project;
      }

      const updated = await tx.project.update({
        where: { id: project.id },
        data: { status: 'ARCHIVED', version: { increment: 1 } },
      });

      await this.quotas.releaseCapacity(
        tx,
        ctx.tenantId,
        'ACTIVE_PROJECTS',
        1,
        `project_archive:${project.id}:${Date.now()}`,
      );

      return updated;
    });
  }

  async restoreProject(ctx: RequestTenantContext, projectId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const project = await this.assertProjectAccess(
        tx,
        ctx,
        projectId,
        Permissions.PROJECT_ARCHIVE,
      );
      if (project.status === 'ACTIVE') {
        return project;
      }

      await this.quotas.reserveCapacity(
        tx,
        ctx.tenantId,
        'ACTIVE_PROJECTS',
        1,
        `project_restore:${project.id}:${Date.now()}`,
      );

      return tx.project.update({
        where: { id: project.id },
        data: { status: 'ACTIVE', version: { increment: 1 } },
      });
    });
  }

  async addProjectMember(
    ctx: RequestTenantContext,
    projectId: string,
    input: { membershipId: string; canManage?: boolean },
  ) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      await this.assertProjectAccess(tx, ctx, projectId, Permissions.PROJECT_MEMBER_MANAGE);

      const member = await tx.tenantMembership.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: input.membershipId } },
      });
      if (!member || member.state !== 'ACTIVE') {
        throw new DomainException(
          ErrorCodes.NOT_FOUND,
          'Active workspace member not found',
          HttpStatus.NOT_FOUND,
        );
      }

      return tx.projectMember.upsert({
        where: {
          tenantId_projectId_membershipId: {
            tenantId: ctx.tenantId,
            projectId,
            membershipId: input.membershipId,
          },
        },
        update: { canManage: input.canManage ?? false },
        create: {
          tenantId: ctx.tenantId,
          projectId,
          membershipId: input.membershipId,
          canManage: input.canManage ?? false,
        },
      });
    });
  }
}

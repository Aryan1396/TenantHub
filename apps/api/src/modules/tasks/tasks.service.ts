import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BuiltInRoleSlugs,
  Permissions,
  type RequestTenantContext,
} from '@tenanthub/authorization';
import { ErrorCodes } from '@tenanthub/contracts';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { ProjectsService } from '../projects/projects.service.js';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
  ) {}

  async listProjectTasks(
    ctx: RequestTenantContext,
    projectId: string,
    query: { statusId?: string; priority?: string; search?: string; page?: number; pageSize?: number },
  ) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 50));

    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      await this.projectsService.assertProjectAccess(tx, ctx, projectId, Permissions.TASK_READ);

      const where = {
        tenantId: ctx.tenantId,
        projectId,
        deletedAt: null,
        ...(query.statusId ? { statusId: query.statusId } : {}),
        ...(query.priority ? { priority: query.priority as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' } : {}),
        ...(query.search
          ? {
              OR: [
                { title: { contains: query.search, mode: 'insensitive' as const } },
                { key: { contains: query.search, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      };

      const [items, total] = await Promise.all([
        tx.task.findMany({
          where,
          include: {
            status: { select: { id: true, name: true, isDone: true } },
            assignees: { select: { userId: true } },
            _count: { select: { comments: true, attachments: true } },
          },
          orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.task.count({ where }),
      ]);

      return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
    });
  }

  async getMyWork(ctx: RequestTenantContext) {
    const isOwner = ctx.roleSlugs.includes(BuiltInRoleSlugs.OWNER);
    return this.prisma.withTenant(ctx.tenantId, (tx) =>
      tx.task.findMany({
        where: {
          tenantId: ctx.tenantId,
          deletedAt: null,
          assignees: { some: { userId: ctx.actorId } },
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
        },
        include: {
          project: { select: { id: true, key: true, name: true } },
          status: { select: { id: true, name: true, isDone: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
        take: 100,
      }),
    );
  }

  async createTask(
    ctx: RequestTenantContext,
    projectId: string,
    input: {
      title: string;
      description?: string;
      statusId?: string;
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
      dueDate?: string;
      assigneeIds?: string[];
    },
  ) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const project = await this.projectsService.assertProjectAccess(
        tx,
        ctx,
        projectId,
        Permissions.TASK_CREATE,
      );

      let statusId = input.statusId;
      if (!statusId) {
        const firstStatus = await tx.projectStatus.findFirst({
          where: { tenantId: ctx.tenantId, projectId },
          orderBy: { position: 'asc' },
        });
        if (!firstStatus) {
          throw new DomainException(
            ErrorCodes.VALIDATION_ERROR,
            'Project has no statuses configured',
            HttpStatus.BAD_REQUEST,
          );
        }
        statusId = firstStatus.id;
      } else {
        const status = await tx.projectStatus.findUnique({
          where: { tenantId_id: { tenantId: ctx.tenantId, id: statusId } },
        });
        if (!status || status.projectId !== projectId) {
          throw new DomainException(
            ErrorCodes.VALIDATION_ERROR,
            'Invalid statusId for this project',
            HttpStatus.BAD_REQUEST,
          );
        }
      }

      const taskCount = await tx.task.count({
        where: { tenantId: ctx.tenantId, projectId },
      });
      const taskKey = `${project.key}-${taskCount + 1}`;

      const task = await tx.task.create({
        data: {
          tenantId: ctx.tenantId,
          projectId,
          statusId,
          key: taskKey,
          title: input.title.trim(),
          description: input.description,
          priority: input.priority ?? 'MEDIUM',
          position: (taskCount + 1) * 1000,
          dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
          reporterId: ctx.actorId,
        },
      });

      if (input.assigneeIds?.length) {
        // Verify all assignees are active members of this tenant
        const validMembers = await tx.tenantMembership.findMany({
          where: {
            tenantId: ctx.tenantId,
            userId: { in: input.assigneeIds },
            state: 'ACTIVE',
          },
          select: { userId: true },
        });
        const validIds = validMembers.map((m) => m.userId);
        if (validIds.length !== input.assigneeIds.length) {
          throw new DomainException(
            ErrorCodes.VALIDATION_ERROR,
            'One or more assignees are not active members of this workspace',
            HttpStatus.BAD_REQUEST,
          );
        }
        await tx.taskAssignee.createMany({
          data: validIds.map((userId) => ({
            tenantId: ctx.tenantId,
            taskId: task.id,
            userId,
          })),
        });
      }

      await tx.taskActivity.create({
        data: {
          tenantId: ctx.tenantId,
          taskId: task.id,
          actorId: ctx.actorId,
          action: 'task.created',
          metadata: { key: task.key, title: task.title },
        },
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: ctx.tenantId,
          eventType: 'task.created',
          payload: { tenantId: ctx.tenantId, projectId, taskId: task.id, key: task.key },
        },
      });

      return task;
    });
  }

  async updateTask(
    ctx: RequestTenantContext,
    taskId: string,
    input: {
      version: number;
      title?: string;
      description?: string;
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
      dueDate?: string | null;
    },
  ) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const existing = await tx.task.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: taskId } },
      });
      if (!existing || existing.deletedAt) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Task not found', HttpStatus.NOT_FOUND);
      }

      await this.projectsService.assertProjectAccess(
        tx,
        ctx,
        existing.projectId,
        Permissions.TASK_UPDATE,
      );

      // Optimistic concurrency check
      const updated = await tx.task.updateMany({
        where: {
          tenantId: ctx.tenantId,
          id: taskId,
          version: input.version,
          deletedAt: null,
        },
        data: {
          ...(input.title !== undefined ? { title: input.title.trim() } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.dueDate !== undefined
            ? { dueDate: input.dueDate ? new Date(input.dueDate) : null }
            : {}),
          version: { increment: 1 },
        },
      });

      if (updated.count === 0) {
        throw new DomainException(
          ErrorCodes.VERSION_CONFLICT,
          'Task was modified by another user. Refresh and retry.',
          HttpStatus.CONFLICT,
          { currentVersion: existing.version },
        );
      }

      await tx.taskActivity.create({
        data: {
          tenantId: ctx.tenantId,
          taskId,
          actorId: ctx.actorId,
          action: 'task.updated',
        },
      });

      return tx.task.findUnique({ where: { id: taskId } });
    });
  }

  async moveTask(
    ctx: RequestTenantContext,
    taskId: string,
    input: { statusId: string; position: number; version: number },
  ) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const existing = await tx.task.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: taskId } },
      });
      if (!existing || existing.deletedAt) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Task not found', HttpStatus.NOT_FOUND);
      }

      await this.projectsService.assertProjectAccess(
        tx,
        ctx,
        existing.projectId,
        Permissions.TASK_MOVE,
      );

      const status = await tx.projectStatus.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: input.statusId } },
      });
      if (!status || status.projectId !== existing.projectId) {
        throw new DomainException(
          ErrorCodes.VALIDATION_ERROR,
          'Invalid target status for this project',
          HttpStatus.BAD_REQUEST,
        );
      }

      const updated = await tx.task.updateMany({
        where: { tenantId: ctx.tenantId, id: taskId, version: input.version },
        data: {
          statusId: input.statusId,
          position: input.position,
          version: { increment: 1 },
        },
      });

      if (updated.count === 0) {
        throw new DomainException(
          ErrorCodes.VERSION_CONFLICT,
          'Task was moved concurrently. Refresh and retry.',
          HttpStatus.CONFLICT,
        );
      }

      await tx.taskActivity.create({
        data: {
          tenantId: ctx.tenantId,
          taskId,
          actorId: ctx.actorId,
          action: 'task.moved',
          metadata: { statusId: input.statusId, statusName: status.name },
        },
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: ctx.tenantId,
          eventType: 'task.moved',
          payload: {
            tenantId: ctx.tenantId,
            projectId: existing.projectId,
            taskId,
            statusId: input.statusId,
            position: input.position,
          },
        },
      });

      return tx.task.findUnique({ where: { id: taskId } });
    });
  }

  async addComment(ctx: RequestTenantContext, taskId: string, body: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const task = await tx.task.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: taskId } },
      });
      if (!task || task.deletedAt) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Task not found', HttpStatus.NOT_FOUND);
      }

      await this.projectsService.assertProjectAccess(
        tx,
        ctx,
        task.projectId,
        Permissions.COMMENT_CREATE,
      );

      const comment = await tx.taskComment.create({
        data: {
          tenantId: ctx.tenantId,
          taskId,
          authorId: ctx.actorId,
          body: body.trim(),
        },
      });

      await tx.taskActivity.create({
        data: {
          tenantId: ctx.tenantId,
          taskId,
          actorId: ctx.actorId,
          action: 'comment.created',
          metadata: { commentId: comment.id },
        },
      });

      return comment;
    });
  }

  async listComments(ctx: RequestTenantContext, taskId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const task = await tx.task.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: taskId } },
      });
      if (!task || task.deletedAt) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Task not found', HttpStatus.NOT_FOUND);
      }
      await this.projectsService.assertProjectAccess(
        tx,
        ctx,
        task.projectId,
        Permissions.COMMENT_READ,
      );
      return tx.taskComment.findMany({
        where: { tenantId: ctx.tenantId, taskId },
        orderBy: { createdAt: 'asc' },
      });
    });
  }

  async softDeleteTask(ctx: RequestTenantContext, taskId: string) {
    return this.prisma.withTenant(ctx.tenantId, async (tx) => {
      const task = await tx.task.findUnique({
        where: { tenantId_id: { tenantId: ctx.tenantId, id: taskId } },
      });
      if (!task || task.deletedAt) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'Task not found', HttpStatus.NOT_FOUND);
      }
      await this.projectsService.assertProjectAccess(
        tx,
        ctx,
        task.projectId,
        Permissions.TASK_DELETE,
      );
      return tx.task.update({
        where: { id: taskId },
        data: { deletedAt: new Date(), version: { increment: 1 } },
      });
    });
  }
}

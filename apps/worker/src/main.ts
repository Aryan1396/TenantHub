import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import nodemailer from 'nodemailer';
import { loadBaseEnv } from '@tenanthub/config';
import { createPrismaClient, withTenantContext } from '@tenanthub/database';
import { createLogger } from '@tenanthub/logger';

const env = loadBaseEnv();
const logger = createLogger({ service: 'tenanthub-worker', level: env.LOG_LEVEL });
const prisma = createPrismaClient(env.DATABASE_URL);
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? 'localhost',
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,
});

const outboxQueue = new Queue('tenanthub-outbox', { connection });

/**
 * Claims pending outbox events across tenants using FOR UPDATE SKIP LOCKED
 * and dispatches them to BullMQ for at-least-once delivery.
 */
async function relayOutboxBatch(): Promise<number> {
  const claimed = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{ id: string; tenant_id: string; event_type: string; payload: unknown }>
    >`
      SELECT id, tenant_id, event_type, payload
      FROM outbox_events
      WHERE status = 'PENDING'
        AND (locked_until IS NULL OR locked_until < NOW())
      ORDER BY created_at ASC
      LIMIT 25
      FOR UPDATE SKIP LOCKED
    `;

    if (rows.length === 0) return [];

    const ids = rows.map((r) => r.id);
    await tx.$executeRaw`
      UPDATE outbox_events
      SET status = 'PROCESSING',
          locked_until = NOW() + INTERVAL '60 seconds',
          attempts = attempts + 1
      WHERE id = ANY(${ids}::uuid[])
    `;
    return rows;
  });

  for (const evt of claimed) {
    await outboxQueue.add(
      evt.event_type,
      { eventId: evt.id, tenantId: evt.tenant_id, eventType: evt.event_type, payload: evt.payload },
      {
        jobId: `outbox_${evt.id}`,
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );
  }

  return claimed.length;
}

const worker = new Worker(
  'tenanthub-outbox',
  async (job) => {
    const { eventId, tenantId, eventType, payload } = job.data as {
      eventId: string;
      tenantId: string;
      eventType: string;
      payload: Record<string, unknown>;
    };

    await withTenantContext(prisma, tenantId, async (tx) => {
      // Idempotency guard: skip if already processed
      const already = await tx.processedEvent.findUnique({
        where: {
          tenantId_consumer_eventId: {
            tenantId,
            consumer: 'worker-outbox',
            eventId,
          },
        },
      });
      if (already) return;

      if (eventType === 'invitation.created' && typeof payload.email === 'string') {
        await transporter
          .sendMail({
            from: process.env.SMTP_FROM ?? 'no-reply@tenanthub.local',
            to: payload.email,
            subject: 'You have been invited to a TenantHub workspace',
            text: `Accept your workspace invitation using token: ${String(payload.token ?? '[redacted]')}`,
          })
          .catch((err) => logger.warn({ err: String(err) }, 'SMTP delivery skipped/failed'));
      }

      if (eventType === 'export.requested' && typeof payload.exportJobId === 'string') {
        const actorId = String(payload.actorId ?? '');
        const membership = await tx.tenantMembership.findUnique({
          where: { tenantId_userId: { tenantId, userId: actorId } },
        });
        // Reauthorize actor at execution time: deny if removed/suspended
        if (!membership || membership.state !== 'ACTIVE') {
          await tx.exportJob.update({
            where: { id: payload.exportJobId },
            data: { status: 'FAILED' },
          });
        } else {
          await tx.exportJob.update({
            where: { id: payload.exportJobId },
            data: {
              status: 'COMPLETED',
              storageKey: `${tenantId}/exports/${payload.exportJobId}.csv`,
              completedAt: new Date(),
            },
          });
        }
      }

      await tx.processedEvent.create({
        data: { tenantId, consumer: 'worker-outbox', eventId },
      });

      await tx.outboxEvent.update({
        where: { id: eventId },
        data: { status: 'COMPLETED', publishedAt: new Date() },
      });
    });
  },
  { connection, concurrency: 5 },
);

worker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err: err.message }, 'Outbox job failed');
});

async function start() {
  logger.info('TenantHub worker started');
  const timer = setInterval(() => {
    relayOutboxBatch().catch((err) => {
      logger.error({ err: String(err) }, 'Outbox relay error');
    });
  }, 2000);

  const shutdown = async () => {
    clearInterval(timer);
    await worker.close();
    await outboxQueue.close();
    await connection.quit();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  logger.error({ err: String(err) }, 'Fatal worker error');
  process.exit(1);
});

import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  createPrismaClient,
  type GlobalTx,
  type PrismaClient,
  type TenantTx,
  withAuthUserContext,
  withGlobalContext,
  withTenantContext,
} from '@tenanthub/database';

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  public readonly client: PrismaClient;

  constructor() {
    this.client = createPrismaClient(process.env.DATABASE_URL);
  }

  async onModuleInit(): Promise<void> {
    await this.client.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }

  withTenant<T>(tenantId: string, fn: (tx: TenantTx) => Promise<T>): Promise<T> {
    return withTenantContext(this.client, tenantId, fn);
  }

  withAuthUser<T>(userId: string, fn: (tx: GlobalTx) => Promise<T>): Promise<T> {
    return withAuthUserContext(this.client, userId, fn);
  }

  withGlobal<T>(fn: (tx: GlobalTx) => Promise<T>): Promise<T> {
    return withGlobalContext(this.client, fn);
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.client.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}

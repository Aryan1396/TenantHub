import { Global, Module } from '@nestjs/common';
import { MetricsService } from './metrics.service.js';
import { PrismaService } from './prisma.service.js';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [PrismaService, RedisService, MetricsService],
  exports: [PrismaService, RedisService, MetricsService],
})
export class InfrastructureModule {}

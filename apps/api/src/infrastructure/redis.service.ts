import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { createLogger } from '@tenanthub/logger';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = createLogger({ service: 'api-redis' });
  public readonly client: Redis;
  private available = false;

  constructor() {
    const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
    this.client = new Redis(url, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      lazyConnect: true,
    });

    this.client.on('ready', () => {
      this.available = true;
    });
    this.client.on('error', (err) => {
      this.available = false;
      this.logger.warn({ err: err.message }, 'Redis unavailable; operating in degraded mode');
    });
    this.client.on('close', () => {
      this.available = false;
    });

    this.client.connect().catch(() => {
      this.available = false;
    });
  }

  isAvailable(): boolean {
    return this.available && this.client.status === 'ready';
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (!this.isAvailable()) return null;
    try {
      const val = await this.client.get(key);
      return val ? (JSON.parse(val) as T) : null;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.isAvailable()) return;
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Degraded mode: cache write failure must not break requests
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (!this.isAvailable() || keys.length === 0) return;
    try {
      await this.client.del(...keys);
    } catch {
      // Ignore in degraded mode
    }
  }

  /**
   * Sliding-window / fixed-window atomic rate limit check.
   * Returns { allowed, remaining, resetSeconds }.
   * On Redis outage, fails open for non-security rate limits while DB/auth remain fail-closed.
   */
  async checkRateLimit(
    bucketKey: string,
    limit: number,
    windowSeconds: number,
  ): Promise<{ allowed: boolean; remaining: number; resetSeconds: number }> {
    if (!this.isAvailable()) {
      return { allowed: true, remaining: limit, resetSeconds: windowSeconds };
    }
    try {
      const count = await this.client.incr(bucketKey);
      if (count === 1) {
        await this.client.expire(bucketKey, windowSeconds);
      }
      const ttl = await this.client.ttl(bucketKey);
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        resetSeconds: ttl > 0 ? ttl : windowSeconds,
      };
    } catch {
      return { allowed: true, remaining: limit, resetSeconds: windowSeconds };
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit().catch(() => undefined);
  }
}

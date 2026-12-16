import { Injectable } from '@nestjs/common';
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

@Injectable()
export class MetricsService {
  public readonly registry = new Registry();
  public readonly httpRequestsTotal: Counter;
  public readonly httpRequestDurationMs: Histogram;
  public readonly tenantDenialsTotal: Counter;
  public readonly quotaRejectsTotal: Counter;

  constructor() {
    collectDefaultMetrics({ register: this.registry });

    this.httpRequestsTotal = new Counter({
      name: 'tenanthub_http_requests_total',
      help: 'Total HTTP requests by method, route_class, and status_code',
      labelNames: ['method', 'route_class', 'status_code'],
      registers: [this.registry],
    });

    this.httpRequestDurationMs = new Histogram({
      name: 'tenanthub_http_request_duration_ms',
      help: 'HTTP request latency in milliseconds',
      labelNames: ['method', 'route_class', 'status_code'],
      buckets: [5, 10, 25, 50, 100, 200, 500, 1000, 2500],
      registers: [this.registry],
    });

    this.tenantDenialsTotal = new Counter({
      name: 'tenanthub_tenant_denials_total',
      help: 'Total tenant isolation or permission denials by reason',
      labelNames: ['reason'],
      registers: [this.registry],
    });

    this.quotaRejectsTotal = new Counter({
      name: 'tenanthub_quota_rejects_total',
      help: 'Total strict quota rejections by resource_type',
      labelNames: ['resource_type'],
      registers: [this.registry],
    });
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }
}

import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { MockBillingProvider } from './infrastructure/mock-billing.provider.js';

@Module({
  controllers: [BillingController],
  providers: [BillingService, MockBillingProvider],
  exports: [BillingService],
})
export class BillingModule {}

import { Module } from '@nestjs/common';
import { SaleController } from './sale.controller';
import { SaleService } from './sale.service';
import { SubscriptionModule } from '../subscription/subscription.module';

@Module({
  controllers: [SaleController],
  providers: [SaleService],
  imports: [ SubscriptionModule],
})
export class SaleModule {}

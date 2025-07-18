import { Module } from '@nestjs/common';
import { PaymentService } from './payment.service';
import { PaymentController } from './payment.controller';
import { WaveService } from './wave.service';

@Module({
  providers: [PaymentService , WaveService],
  controllers: [PaymentController ],
  exports: [PaymentService , WaveService],
})
export class PaymentModule {}

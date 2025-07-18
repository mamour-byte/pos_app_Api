import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { CompanyModule } from './company/company.module';
import { PrismaModule } from '../prisma/prisma.module'; 
import { ProductModule } from './product/product.module'; 
import { SaleModule } from './sale/sale.module'; 
import { EmailModule } from './email/email.module';
import { PaymentModule } from './payment/payment.module';
import { SubscriptionModule } from './subscription/subscription.module';

@Module({
  imports: [
    AuthModule,
    UserModule,
    CompanyModule,
    PrismaModule,
    ProductModule,
    SaleModule,
    EmailModule,
    PaymentModule,
    SubscriptionModule, // Uncomment if SubscriptionModule is needed
  ],
  controllers: [],
  providers: [],
})


export class AppModule {}

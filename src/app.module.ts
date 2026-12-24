import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { RedisModule } from './redis/redis.module';
import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { CompanyModule } from './company/company.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductModule } from './product/product.module';
import { SaleModule } from './sale/sale.module';
import { EmailModule } from './email/email.module';
import { PaymentModule } from './payment/payment.module';
import { SubscriptionModule } from './subscription/subscription.module';
import { BranchModule } from './branch/branch.module';
import { ProductCategoryModule } from './product-category/product-category.module';
import { CashSessionModule } from './cash-session/cash-session.module';
import { CreditNoteModule } from './credit-note/credit-note.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    RedisModule,
    AuthModule,
    UserModule,
    CompanyModule,
    PrismaModule,
    ProductModule,
    SaleModule,
    EmailModule,
    PaymentModule,
    SubscriptionModule,
    BranchModule,
    CashSessionModule,
    ProductCategoryModule,
    CreditNoteModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}

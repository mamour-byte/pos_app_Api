import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { CompanyModule } from './company/company.module';
import { PrismaModule } from '../prisma/prisma.module'; 
import { ProductModule } from './product/product.module'; 
import { SaleModule } from './sale/sale.module'; 

@Module({
  imports: [
    AuthModule,
    UserModule,
    CompanyModule,
    PrismaModule,
    ProductModule,
    SaleModule

  ],
  controllers: [],
  providers: [],
})
export class AppModule {}

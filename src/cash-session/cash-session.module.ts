import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { CashSessionController } from './cash-session.controller';
import { CashSessionService } from './cash-session.service';

@Module({
  imports: [PrismaModule],
  controllers: [CashSessionController],
  providers: [CashSessionService],
  exports: [CashSessionService],
})
export class CashSessionModule {}

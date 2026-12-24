import { Module } from '@nestjs/common';
import { UsersController } from './user.controller';
import { UsersService } from './user.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@Module({
  imports: [PrismaModule],
  controllers: [UsersController],
  providers: [UsersService, PermissionsGuard],
  exports: [UsersService, PermissionsGuard],
})
export class UserModule {}

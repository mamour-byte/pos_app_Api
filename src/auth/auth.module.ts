import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy';
import { UserModule } from '../user/user.module';
import { PrismaService } from '../../prisma/prisma.service';
import { UsersService } from '../user/user.service';
import { EmailModule } from '../email/email.module'; 


@Module({
  imports: [
    UserModule,
    PassportModule,
    EmailModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: '7d' },
    }),
  ],
  providers: [AuthService, JwtStrategy ,  PrismaService, UsersService,],
  controllers: [AuthController],
})
export class AuthModule {}

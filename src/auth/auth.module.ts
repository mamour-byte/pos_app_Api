import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy';
import { UserModule } from '../user/user.module';
import { EmailModule } from '../email/email.module';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { TokenService } from './token.service';
import { AdminGuard } from './guards/admin.guard';
import { SmsService } from './sms.service';

@Module({
  imports: [
    UserModule,
    PassportModule,
    EmailModule,
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.get<string>('JWT_SECRET');
        if (!secret) {
          throw new Error('JWT_SECRET environment variable is not defined');
        }
        if (secret.length < 64) {
          throw new Error('JWT_SECRET must contain at least 64 characters');
        }

        return {
          secret,
          signOptions: {
            expiresIn: '1h',
            algorithm: 'HS512',
            issuer: 'pos-app-api',
            audience: 'pos-app-client',
          },
        };
      },
    }),
  ],
  providers: [
    AuthService,
    JwtStrategy,
    TokenService,
    SmsService,
    AdminGuard,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
  controllers: [AuthController],
})
export class AuthModule {}

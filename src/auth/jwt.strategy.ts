import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    const secret = config.get<string>('JWT_SECRET');
    if (!secret) throw new Error('JWT_SECRET environment variable is not defined');
    if (secret.length < 64) {
      throw new Error('JWT_SECRET must contain at least 64 characters');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: secret,
      ignoreExpiration: false,
      issuer: 'pos-app-api',
      audience: 'pos-app-client',
      algorithms: ['HS512'],
    });
  }

  async validate(payload: any) {
    return {
      userId: payload.sub,
      email: payload.email,
      phoneNumber: payload.phoneNumber,
      companyId: payload.companyId,
      role: payload.role,
      branchId: payload.branchId,
    };
  }
}

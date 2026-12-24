import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { Logger } from '@nestjs/common';
import { createHash } from 'crypto';

@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async createRefreshToken(userId: string, deviceId?: string) {
    const expiresIn = 60 * 60 * 24 * 90; // 90 jours
    const expiration = new Date();
    expiration.setTime(expiration.getTime() + expiresIn * 1000);

    const token = this.jwtService.sign(
      { sub: userId, type: 'refresh', deviceId },
      {
        expiresIn: `${expiresIn}s`,
        algorithm: 'HS512',
        issuer: 'pos-app-api',
        audience: 'pos-app-client',
      },
    );

    await this.prisma.refreshToken.create({
      data: {
        token: this.hashToken(token),
        userId,
        deviceId: deviceId ?? null,
        expiresAt: expiration,
      },
    });

    return token;
  }

  async validateRefreshToken(token: string) {
    let payload: any;
    try {
      payload = this.jwtService.verify(token, {
        algorithms: ['HS512'],
        issuer: 'pos-app-api',
        audience: 'pos-app-client',
      });
    } catch {
      return null;
    }

    if (payload?.type !== 'refresh') {
      return null;
    }

    const refreshToken = await this.prisma.refreshToken.findFirst({
      where: {
        token: this.hashToken(token),
        revokedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      include: {
        user: true,
      },
    });

    if (!refreshToken) {
      return null;
    }

    return refreshToken.user;
  }

  async revokeRefreshToken(token: string) {
    await this.prisma.refreshToken.updateMany({
      where: { token: this.hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeDeviceTokens(userId: string, deviceId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, deviceId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllUserTokens(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async cleanupExpiredTokens() {
    const result = await this.prisma.refreshToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }],
      },
    });
    this.logger.log(`[CRON] ${result.count} refresh tokens expirés supprimés.`);
  }
  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
}

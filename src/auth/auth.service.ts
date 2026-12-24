import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import {
  getSubscriptionGracePeriodDays,
  getSubscriptionPeriodEnd,
} from '../subscription/subscription-plan.config';
import { UsersService } from '../user/user.service';
import {
  LoginWithPinDto,
  PhoneOtpPurpose,
  RegisterWithPhoneDto,
  RequestPhoneOtpDto,
  ResetPinDto,
  UpdateBiometricDto,
  VerifyPhoneOtpDto,
} from './dto/phone-auth.dto';
import { UpdateUserDto } from './dto/update.dto';
import { SmsService } from './sms.service';
import { TokenService } from './token.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly otpTtlMs = 10 * 60 * 1000;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly tokenService: TokenService,
    private readonly smsService: SmsService,
    private readonly config: ConfigService,
  ) {}

  async requestPhoneOtp(data: RequestPhoneOtpDto) {
    const phoneNumber = this.normalizePhoneNumber(data.phoneNumber);
    const existingUser = await this.prisma.user.findUnique({
      where: { phoneNumber },
      select: { id: true },
    });

    if (data.purpose === PhoneOtpPurpose.REGISTER && existingUser) {
      throw new BadRequestException('Numero de telephone deja utilise.');
    }

    if (data.purpose !== PhoneOtpPurpose.REGISTER && !existingUser) {
      throw new NotFoundException('Aucun compte associe a ce numero.');
    }

    const recentOtp = await this.prisma.phoneOtp.findFirst({
      where: {
        phoneNumber,
        purpose: data.purpose,
        createdAt: { gt: new Date(Date.now() - 60 * 1000) },
      },
    });

    if (recentOtp) {
      throw new BadRequestException(
        'Veuillez patienter avant de demander un nouveau code.',
      );
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.prisma.phoneOtp.create({
      data: {
        phoneNumber,
        purpose: data.purpose,
        codeHash: await bcrypt.hash(code, 10),
        expiresAt: new Date(Date.now() + this.otpTtlMs),
      },
    });

    await this.smsService.sendOtp(phoneNumber, code);

    return {
      message: 'Code OTP envoye',
      expiresInSeconds: Math.floor(this.otpTtlMs / 1000),
      ...(this.shouldExposeOtpInResponse() ? { devOtp: code } : {}),
    };
  }

  async verifyPhoneOtp(data: VerifyPhoneOtpDto) {
    const phoneNumber = this.normalizePhoneNumber(data.phoneNumber);
    const otp = await this.prisma.phoneOtp.findFirst({
      where: {
        phoneNumber,
        purpose: data.purpose,
        verifiedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp) {
      throw new UnauthorizedException('Code OTP invalide ou expire.');
    }

    if (otp.attempts >= 5) {
      throw new UnauthorizedException('Trop de tentatives pour ce code OTP.');
    }

    const isValid = await bcrypt.compare(data.code, otp.codeHash);
    if (!isValid) {
      await this.prisma.phoneOtp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException('Code OTP invalide ou expire.');
    }

    await this.prisma.phoneOtp.update({
      where: { id: otp.id },
      data: { verifiedAt: new Date() },
    });

    return {
      otpToken: this.signPhoneOtpToken(phoneNumber, data.purpose),
      expiresInSeconds: Math.floor(this.otpTtlMs / 1000),
    };
  }

  async registerWithPhone(data: RegisterWithPhoneDto) {
    const phoneNumber = this.normalizePhoneNumber(data.phoneNumber);
    this.assertPhoneOtpToken(
      data.otpToken,
      phoneNumber,
      PhoneOtpPurpose.REGISTER,
    );

    if (!data.acceptedTerms) {
      throw new BadRequestException('Les conditions doivent etre acceptees.');
    }

    const existingPhone = await this.prisma.user.findUnique({
      where: { phoneNumber },
      select: { id: true },
    });
    if (existingPhone) {
      throw new BadRequestException('Numero de telephone deja utilise.');
    }

    if (data.email) {
      const existingEmail = await this.usersService.findByEmail(data.email);
      if (existingEmail) {
        throw new BadRequestException('Email deja utilise.');
      }
    }

    const now = new Date();
    const trialEndDate = getSubscriptionPeriodEnd('trial', now);
    const pinHash = await bcrypt.hash(data.pin, 10);

    const { user } = await this.prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          name: data.companyName,
          email: data.companyEmail ?? data.email,
          address: data.companyAddress,
          phone: data.companyPhone ?? phoneNumber,
          branches: {
            create: { name: 'Boutique Principale' },
          },
        },
        include: { branches: true },
      });

      const defaultBranch = company.branches[0];

      const createdUser = await tx.user.create({
        data: {
          email: data.email,
          phoneNumber,
          phoneVerifiedAt: now,
          biometricEnabled: data.biometricEnabled ?? false,
          name: data.name,
          pinHash,
          role: 'admin',
          companyId: company.id,
          branchId: defaultBranch.id,
        },
        select: {
          id: true,
          email: true,
          phoneNumber: true,
          name: true,
          role: true,
          companyId: true,
          branchId: true,
          biometricEnabled: true,
        },
      });

      await tx.subscription.create({
        data: {
          userId: createdUser.id,
          companyId: createdUser.companyId,
          plan: 'trial',
          amount: new Decimal(0),
          status: 'active',
          startDate: now,
          endDate: trialEndDate,
          gracePeriodDays: getSubscriptionGracePeriodDays('trial'),
        },
      });

      return { user: createdUser };
    });

    if (user.email) {
      try {
        await this.emailService.sendWelcomeEmail(user.email, user.name);
      } catch (error) {
        this.logger.warn(
          `Welcome email failed for ${user.email}: ${error?.message ?? 'unknown error'}`,
        );
      }
    }

    const refreshToken = await this.tokenService.createRefreshToken(user.id, data.deviceId);

    return {
      access_token: this.signAccessToken(user),
      refresh_token: refreshToken,
      user,
    };
  }

  async loginWithPin(data: LoginWithPinDto, requireOtp = false) {
    const phoneNumber = this.normalizePhoneNumber(data.phoneNumber);

    if (requireOtp) {
      if (!data.otpToken) {
        throw new BadRequestException('Le token OTP est requis.');
      }
      this.assertPhoneOtpToken(
        data.otpToken,
        phoneNumber,
        PhoneOtpPurpose.LOGIN,
      );
    }

    const user = await this.usersService.findByPhoneNumber(phoneNumber);
    if (!user) {
      await bcrypt.hash('dummy', 10);
      throw new UnauthorizedException('Identifiants invalides');
    }

    if (!user.pinHash) {
      throw new UnauthorizedException('PIN non configure pour ce compte');
    }

    return this.loginUserWithSecret(user, data.pin, user.pinHash, phoneNumber, data.deviceId);
  }

  async resetPin(data: ResetPinDto) {
    const phoneNumber = this.normalizePhoneNumber(data.phoneNumber);
    this.assertPhoneOtpToken(
      data.otpToken,
      phoneNumber,
      PhoneOtpPurpose.RESET_PIN,
    );

    const user = await this.prisma.user.findUnique({
      where: { phoneNumber },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        pinHash: await bcrypt.hash(data.pin, 10),
        loginAttempts: 0,
        isLocked: false,
        lockExpiresAt: null,
      },
    });

    await this.tokenService.revokeAllUserTokens(user.id);

    return { message: 'PIN mis a jour. Veuillez vous reconnecter.' };
  }

  async updateBiometric(userId: string, data: UpdateBiometricDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { biometricEnabled: data.enabled },
      select: {
        id: true,
        phoneNumber: true,
        biometricEnabled: true,
      },
    });
  }

  async refreshAccessToken(refreshToken: string, deviceId?: string) {
    const user = await this.tokenService.validateRefreshToken(refreshToken);
    if (!user) {
      throw new UnauthorizedException('Refresh token invalide ou expire');
    }

    await this.tokenService.revokeRefreshToken(refreshToken);
    const rotatedRefreshToken = await this.tokenService.createRefreshToken(user.id, deviceId);

    return {
      access_token: this.signAccessToken(user),
      refresh_token: rotatedRefreshToken,
    };
  }

  async logoutDevice(userId: string, deviceId: string) {
    await this.tokenService.revokeDeviceTokens(userId, deviceId);
    return { message: 'Appareil deconnecte' };
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      await this.tokenService.revokeRefreshToken(refreshToken);
      return { message: 'Session deconnectee' };
    }

    await this.tokenService.revokeAllUserTokens(userId);
    return { message: 'Toutes les sessions ont ete deconnectees' };
  }

  async updateUser(userId: string, data: UpdateUserDto) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    if (data.password) {
      data.password = await bcrypt.hash(data.password, 10);
    }

    const { companyName, companyAddress, companyPhone, ...userFields } = data;

    const [updatedUser] = await Promise.all([
      this.usersService.updateUser(userId, userFields),
      (companyName || companyAddress || companyPhone) && user.companyId
        ? this.prisma.company.update({
            where: { id: user.companyId },
            data: {
              ...(companyName && { name: companyName }),
              ...(companyAddress && { address: companyAddress }),
              ...(companyPhone && { phone: companyPhone }),
            },
          })
        : Promise.resolve(),
    ]);

    return updatedUser;
  }

  async getProfile(userId: string) {
    return this.usersService.findById(userId);
  }

  private async loginUserWithSecret(
    user: {
      id: string;
      email?: string | null;
      phoneNumber?: string | null;
      name: string;
      role: string;
      companyId: string;
      branchId?: string | null;
      loginAttempts: number;
      lastLoginAttempt?: Date | null;
      isLocked: boolean;
      lockExpiresAt?: Date | null;
    },
    rawSecret: string,
    hashedSecret: string,
    identifier: string,
    deviceId?: string,
  ) {
    const now = new Date();

    if (user.isLocked && user.lockExpiresAt && user.lockExpiresAt > now) {
      this.logger.warn(`Locked account login attempt for: ${identifier}`);
      throw new UnauthorizedException(
        'Compte temporairement bloque. Reessayez dans quelques minutes.',
      );
    }

    if (user.isLocked && user.lockExpiresAt && user.lockExpiresAt <= now) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          isLocked: false,
          lockExpiresAt: null,
          loginAttempts: 0,
        },
      });
      user.isLocked = false;
      user.lockExpiresAt = null;
      user.loginAttempts = 0;
    }

    const isSecretValid = await bcrypt.compare(rawSecret, hashedSecret);
    if (!isSecretValid) {
      const updatedAttempts = (user.loginAttempts ?? 0) + 1;
      const shouldLock = updatedAttempts >= 5;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          loginAttempts: updatedAttempts,
          lastLoginAttempt: now,
          isLocked: shouldLock,
          lockExpiresAt: shouldLock
            ? new Date(now.getTime() + 15 * 60 * 1000)
            : null,
        },
      });

      this.logger.warn(`Failed login attempt for: ${identifier}`);
      throw new UnauthorizedException('Identifiants invalides');
    }

    const accessToken = this.signAccessToken(user);
    const refreshToken = await this.tokenService.createRefreshToken(user.id, deviceId);

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: now,
        lastLoginAttempt: now,
        loginAttempts: 0,
        isLocked: false,
        lockExpiresAt: null,
      },
    });

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      user: {
        id: user.id,
        email: user.email,
        phoneNumber: user.phoneNumber,
        name: user.name,
        role: user.role,
        companyId: user.companyId,
        branchId: user.branchId,
      },
    };
  }

  private normalizePhoneNumber(phoneNumber: string) {
    return phoneNumber.replace(/[\s().-]/g, '');
  }

  private signPhoneOtpToken(phoneNumber: string, purpose: PhoneOtpPurpose) {
    return this.jwtService.sign(
      {
        type: 'phone_otp',
        phoneNumber,
        purpose,
      },
      {
        expiresIn: '10m',
        algorithm: 'HS512',
        issuer: 'pos-app-api',
        audience: 'pos-app-client',
      },
    );
  }

  private assertPhoneOtpToken(
    token: string,
    phoneNumber: string,
    purpose: PhoneOtpPurpose,
  ) {
    let payload: any;
    try {
      payload = this.jwtService.verify(token, {
        algorithms: ['HS512'],
        issuer: 'pos-app-api',
        audience: 'pos-app-client',
      });
    } catch {
      throw new UnauthorizedException('Token OTP invalide ou expire.');
    }

    if (
      payload?.type !== 'phone_otp' ||
      payload?.phoneNumber !== phoneNumber ||
      payload?.purpose !== purpose
    ) {
      throw new UnauthorizedException('Token OTP invalide ou expire.');
    }
  }

  private shouldExposeOtpInResponse() {
    return (
      this.config.get<string>('NODE_ENV') !== 'production' &&
      this.config.get<string>('SMS_EXPOSE_OTP') === 'true'
    );
  }

  private signAccessToken(user: {
    id: string;
    email?: string | null;
    phoneNumber?: string | null;
    companyId: string;
    role?: string;
    branchId?: string | null;
  }) {
    return this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        phoneNumber: user.phoneNumber,
        companyId: user.companyId,
        role: user.role,
        branchId: user.branchId,
      },
      {
        expiresIn: '1h',
        algorithm: 'HS512',
        issuer: 'pos-app-api',
        audience: 'pos-app-client',
      },
    );
  }
}

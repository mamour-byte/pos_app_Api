import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { UsersService } from '../user/user.service';
import { TokenService } from './token.service';
import { SmsService } from './sms.service';
import { ConfigService } from '@nestjs/config';
import { PhoneOtpPurpose } from './dto/phone-auth.dto';
import * as bcrypt from 'bcrypt';

describe('AuthService', () => {
  let service: AuthService;
  let usersService: {
    findByPhoneNumber: jest.Mock;
  };
  let prisma: {
    user: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    phoneOtp: {
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
  };
  let jwtService: {
    sign: jest.Mock;
    verify: jest.Mock;
  };
  let tokenService: {
    createRefreshToken: jest.Mock;
  };
  let smsService: {
    sendOtp: jest.Mock;
  };

  beforeEach(async () => {
    usersService = {
      findByPhoneNumber: jest.fn(),
    };
    prisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      phoneOtp: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    jwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
      verify: jest.fn(),
    };
    tokenService = {
      createRefreshToken: jest.fn().mockResolvedValue('refresh-token'),
    };
    smsService = {
      sendOtp: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
        { provide: PrismaService, useValue: prisma },
        { provide: EmailService, useValue: {} },
        { provide: TokenService, useValue: tokenService },
        { provide: SmsService, useValue: smsService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'SMS_EXPOSE_OTP') return 'true';
              if (key === 'NODE_ENV') return 'test';
              return undefined;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('envoie un OTP SMS pour inscription', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.phoneOtp.findFirst.mockResolvedValue(null);
    prisma.phoneOtp.create.mockResolvedValue({ id: 'otp-id' });

    const result = await service.requestPhoneOtp({
      phoneNumber: '+221771234567',
      purpose: PhoneOtpPurpose.REGISTER,
    });

    expect(result).toMatchObject({
      message: 'Code OTP envoye',
      expiresInSeconds: 600,
    });
    expect(result).toHaveProperty('devOtp');
    expect(smsService.sendOtp).toHaveBeenCalledWith(
      '+221771234567',
      expect.stringMatching(/^\d{6}$/),
    );
  });

  it('envoie un OTP SMS pour connexion nouveau telephone', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'user-id' });
    prisma.phoneOtp.findFirst.mockResolvedValue(null);
    prisma.phoneOtp.create.mockResolvedValue({ id: 'otp-id' });

    const result = await service.requestPhoneOtp({
      phoneNumber: '+221 77 123 45 67',
      purpose: PhoneOtpPurpose.LOGIN,
    });

    expect(result).toMatchObject({
      message: 'Code OTP envoye',
      expiresInSeconds: 600,
    });
    expect(smsService.sendOtp).toHaveBeenCalledWith(
      '+221771234567',
      expect.stringMatching(/^\d{6}$/),
    );
  });

  it('verifie un OTP SMS et retourne un token OTP court', async () => {
    prisma.phoneOtp.findFirst.mockResolvedValue({
      id: 'otp-id',
      codeHash: await bcrypt.hash('123456', 10),
      attempts: 0,
    });
    prisma.phoneOtp.update.mockResolvedValue({ id: 'otp-id' });

    await expect(
      service.verifyPhoneOtp({
        phoneNumber: '+221771234567',
        purpose: PhoneOtpPurpose.LOGIN,
        code: '123456',
      }),
    ).resolves.toEqual({
      otpToken: 'signed-token',
      expiresInSeconds: 600,
    });
    expect(prisma.phoneOtp.update).toHaveBeenCalledWith({
      where: { id: 'otp-id' },
      data: { verifiedAt: expect.any(Date) },
    });
  });

  it('connecte par telephone et PIN puis retourne access et refresh tokens', async () => {
    usersService.findByPhoneNumber.mockResolvedValue({
      id: 'user-id',
      email: null,
      phoneNumber: '+221771234567',
      pinHash: await bcrypt.hash('123456', 10),
      name: 'Awa Demo',
      role: 'admin',
      companyId: 'company-id',
      branchId: 'branch-id',
      loginAttempts: 0,
      lastLoginAttempt: null,
      isLocked: false,
      lockExpiresAt: null,
    });
    prisma.user.update.mockResolvedValue({ id: 'user-id' });

    await expect(
      service.loginWithPin({
        phoneNumber: '+221771234567',
        pin: '123456',
      }),
    ).resolves.toMatchObject({
      access_token: 'signed-token',
      refresh_token: 'refresh-token',
      user: {
        id: 'user-id',
        phoneNumber: '+221771234567',
        role: 'admin',
        companyId: 'company-id',
      },
    });
  });
});

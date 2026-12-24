import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsJWT,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

function normalizePhoneInput(value: unknown) {
  return typeof value === 'string' ? value.replace(/[\s().-]/g, '') : value;
}

export enum PhoneOtpPurpose {
  REGISTER = 'register',
  LOGIN = 'login',
  RESET_PIN = 'reset_pin',
}

export class RequestPhoneOtpDto {
  @Transform(({ value }) => normalizePhoneInput(value))
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'Numero de telephone invalide',
  })
  phoneNumber: string;

  @IsEnum(PhoneOtpPurpose)
  purpose: PhoneOtpPurpose;
}

export class VerifyPhoneOtpDto extends RequestPhoneOtpDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Le code OTP doit contenir 6 chiffres' })
  code: string;
}

export class RegisterWithPhoneDto {
  @Transform(({ value }) => normalizePhoneInput(value))
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'Numero de telephone invalide',
  })
  phoneNumber: string;

  @IsJWT()
  otpToken: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Le PIN doit contenir 6 chiffres' })
  pin: string;

  @IsString()
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @MaxLength(160)
  companyName: string;

  @IsOptional()
  @IsEmail()
  companyEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  companyAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  companyPhone?: string;

  @IsBoolean()
  acceptedTerms: boolean;

  @IsOptional()
  @IsBoolean()
  biometricEnabled?: boolean;

  @IsOptional()
  @IsString()
  deviceId?: string;
}

export class LoginWithPinDto {
  @Transform(({ value }) => normalizePhoneInput(value))
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'Numero de telephone invalide',
  })
  phoneNumber: string;

  @IsString()
  @MinLength(6)
  @MaxLength(6)
  @Matches(/^\d{6}$/, { message: 'Le PIN doit contenir 6 chiffres' })
  pin: string;

  @IsOptional()
  @IsJWT()
  otpToken?: string;

  @IsOptional()
  @IsString()
  deviceId?: string;
}

export class ResetPinDto {
  @Transform(({ value }) => normalizePhoneInput(value))
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'Numero de telephone invalide',
  })
  phoneNumber: string;

  @IsJWT()
  otpToken: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Le PIN doit contenir 6 chiffres' })
  pin: string;
}

export class UpdateBiometricDto {
  @IsBoolean()
  enabled: boolean;
}

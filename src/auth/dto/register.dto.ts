// src/auth/dto/register.dto.ts
import { IsString, IsEmail, MinLength, IsBoolean, MaxLength } from 'class-validator';

export class RegisterDto {
  // Infos utilisateur
  @IsString()
  @MaxLength(120)
  name: string;

  @IsEmail()
  email: string;

  @MinLength(8)
  @MaxLength(128)
  password: string;

  // Infos entreprise
  @IsString()
  @MaxLength(160)
  companyName: string;

  @IsEmail()
  companyEmail: string;

  @IsString()
  @MaxLength(240)
  companyAddress: string;

  @IsString()
  @MaxLength(40)
  companyPhone: string;

  @IsBoolean()
  acceptedTerms: boolean;
}

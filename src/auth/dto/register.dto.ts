// src/auth/dto/register.dto.ts
import { IsString, IsEmail, MinLength, IsBoolean } from 'class-validator';

export class RegisterDto {
  // Infos utilisateur
  @IsString()
  name: string;

  @IsEmail()
  email: string;

  @MinLength(6)
  password: string;

  // Infos entreprise
  @IsString()
  companyName: string;

  @IsEmail()
  companyEmail: string;

  @IsString()
  companyAddress: string;

  @IsString()
  companyPhone: string;

  @IsBoolean()
  acceptedTerms: boolean;
}

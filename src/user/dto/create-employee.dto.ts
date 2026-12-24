import {
  IsIn, IsNotEmpty, IsOptional, IsString, IsUUID,
  Matches, MaxLength, MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class CreateEmployeeDto {
  @Transform(({ value }) => typeof value === 'string' ? value.replace(/[\s().-]/g, '') : value)
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, { message: 'Numéro de téléphone invalide' })
  phoneNumber: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Le PIN doit contenir 6 chiffres' })
  pin: string;

  @IsString()
  @MaxLength(120)
  @IsNotEmpty({ message: 'Le nom est requis' })
  name: string;

  @IsIn(['manager', 'cashier'], { message: 'Le rôle doit être manager ou cashier' })
  role: string;

  @IsUUID('4', { message: "L'identifiant de la boutique doit être un UUID valide" })
  branchId: string;
}

export class SetPermissionsDto {
  @IsNotEmpty()
  permissions: { permission: string; granted: boolean }[];
}

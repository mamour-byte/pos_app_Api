import { IsString, IsEmail, MinLength, IsEnum } from 'class-validator';

export enum UserRoleDto {
  admin = 'admin',
  manager = 'manager',
  cashier = 'cashier',
}

export class CreateUserDto {
  @IsString()
  name: string;

  @IsEmail()
  email: string;

  @MinLength(6)
  password: string;

  @IsEnum(UserRoleDto)
  role: UserRoleDto;
}

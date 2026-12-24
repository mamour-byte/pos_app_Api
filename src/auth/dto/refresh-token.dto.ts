import { IsString, MinLength, IsOptional } from 'class-validator';

export class RefreshTokenDto {
  @IsString()
  @MinLength(10)
  refreshToken: string;

  @IsString()
  @IsOptional()
  deviceId?: string;
}

import { IsString, IsEnum, IsOptional } from 'class-validator';

export class UpdatePaymentDto {
  @IsOptional()
  @IsEnum(['pending', 'completed', 'failed', 'cancelled'])
  status?: 'pending' | 'completed' | 'failed' | 'cancelled';

  @IsOptional()
  @IsString()
  transactionReference?: string;
}

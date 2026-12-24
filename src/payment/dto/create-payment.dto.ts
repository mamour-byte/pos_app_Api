import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreatePaymentDto {
  @IsUUID()
  subscriptionId: string;

  @IsEnum(['wave', 'orange_money', 'free_money', 'cash'])
  paymentMethod: 'wave' | 'orange_money' | 'free_money' | 'cash';

  @IsString()
  phoneNumber: string;

  @IsOptional()
  amount?: number;
}

import { IsIn, IsNotEmpty, IsNumber, IsString, Min } from 'class-validator';

export class CreateCashTransactionDto {
  @IsNumber()
  @Min(0.01, { message: 'Le montant de la transaction doit être supérieur à 0' })
  amount: number;

  @IsIn(['IN', 'OUT'], { message: 'Le type doit être IN (entrée) ou OUT (sortie)' })
  type: string;

  @IsString()
  @IsNotEmpty({ message: 'La raison de la transaction est requise' })
  reason: string;
}

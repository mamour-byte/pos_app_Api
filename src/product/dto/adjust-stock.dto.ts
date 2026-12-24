import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID } from 'class-validator';

export class AdjustStockDto {
  @IsUUID('4')
  @IsNotEmpty({ message: 'L\'identifiant de la boutique (branchId) est requis' })
  branchId: string;

  @IsNumber()
  @IsNotEmpty({ message: 'La quantité est requise' })
  quantity: number;

  @IsIn(['RESTOCK', 'ADJUSTMENT', 'LOSS', 'TRANSFER'], {
    message: 'Le type d\'ajustement doit être RESTOCK, ADJUSTMENT, LOSS ou TRANSFER',
  })
  @IsNotEmpty({ message: 'Le type d\'ajustement est requis' })
  type: string;

  @IsString()
  @IsOptional()
  description?: string;
}

import {
  IsUUID,
  IsInt,
  IsString,
  IsOptional,
  IsEnum,
  Min,
} from 'class-validator';

export enum StockMovementTypeDto {
  in = 'in',
  out = 'out',
  adjustment = 'adjustment',
}

export class CreateStockMovementDto {
  @IsUUID()
  productId: string;

  @IsEnum(StockMovementTypeDto)
  type: StockMovementTypeDto;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @IsString()
  reason?: string;
}

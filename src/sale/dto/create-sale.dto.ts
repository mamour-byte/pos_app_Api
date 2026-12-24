import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SaleProductDto {
  @IsUUID('4')
  productId: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @IsNumber()
  price?: number;
}

export class CreateSaleDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SaleProductDto)
  products: SaleProductDto[];

  @IsUUID('4')
  @IsOptional()
  branchId?: string;

  @IsString()
  @IsIn(['CASH', 'WAVE', 'ORANGE_MONEY', 'CARD', 'CREDIT_NOTE'])
  @IsOptional()
  paymentMethod?: string;

  @IsString()
  @IsOptional()
  paymentReference?: string;

  @IsUUID('4')
  @IsOptional()
  creditNoteId?: string;

  @IsUUID('4')
  @IsOptional()
  offlineId?: string;

  @IsUUID('4')
  @IsOptional()
  sessionId?: string;

  @IsNumber()
  @IsOptional()
  total?: number;

  @IsOptional()
  @IsDateString({ strict: false })
  createdAt?: string;
}

// src/sale/dto/create-sale.dto.ts
import {
  IsArray,
  ValidateNested,
  IsUUID,
  IsInt,
  IsNumber,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SaleProductDto {
  @IsUUID()
  productId: string;

  @IsInt()
  quantity: number;

  @IsNumber()
  price: number;
}

export class CreateSaleDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaleProductDto)
  products: SaleProductDto[];
}

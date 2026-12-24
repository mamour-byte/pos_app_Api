import { IsArray, ValidateNested, IsUUID, IsInt, IsNumber, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateSaleProductDto {
  @IsUUID()
  productId: string;

  @IsInt()
  quantity: number;

  @IsNumber()
  price: number;
}

export class UpdateSaleDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateSaleProductDto)
  products?: UpdateSaleProductDto[];
}

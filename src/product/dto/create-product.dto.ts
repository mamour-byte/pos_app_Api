import { IsBoolean, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export class CreateProductDto {
  @IsString()
  @IsNotEmpty({ message: 'Le nom du produit est requis' })
  name: string;

  @IsNumber()
  @Min(0, { message: 'Le prix doit être positif' })
  price: number;

  @IsNumber()
  @Min(0, { message: "Le prix d'achat doit être positif" })
  @IsOptional()
  costPrice?: number;

  @IsNumber()
  @Min(0, { message: 'Le stock initial ne peut pas être négatif' })
  @IsOptional()
  stock?: number;

  @IsString()
  @IsOptional()
  sku?: string;

  @IsString()
  @IsOptional()
  barcode?: string;

  @IsBoolean()
  @IsOptional()
  trackStock?: boolean;

  @IsUUID('4')
  @IsOptional()
  branchId?: string;

  @IsUUID('4')
  @IsOptional()
  categoryId?: string;
}

import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateBranchDto {
  @IsString({ message: 'Le nom doit être une chaîne' })
  @IsNotEmpty({ message: 'Le nom de la boutique est requis' })
  name: string;

  @IsString({ message: 'L\'adresse doit être une chaîne' })
  @IsOptional()
  address?: string;

  @IsString({ message: 'Le numéro de téléphone doit être une chaîne' })
  @IsOptional()
  phone?: string;
}

import { IsNumber, IsOptional, IsUUID, Min } from 'class-validator';

export class OpenSessionDto {
  @IsNumber({}, { message: 'Le montant d\'ouverture doit être un nombre' })
  @Min(0, { message: 'Le montant d\'ouverture ne peut pas être négatif' })
  openingBalance: number;

  @IsUUID('4')
  @IsOptional()
  branchId?: string;
}

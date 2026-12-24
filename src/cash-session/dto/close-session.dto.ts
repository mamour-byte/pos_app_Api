import { IsNumber, Min } from 'class-validator';

export class CloseSessionDto {
  @IsNumber({}, { message: 'Le montant réel de clôture doit être un nombre' })
  @Min(0, { message: 'Le montant de clôture ne peut pas être négatif' })
  closingBalance: number;
}

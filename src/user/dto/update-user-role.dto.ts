import { IsEnum } from 'class-validator';
import { UserRoleDto } from './create-user.dto';

export class UpdateUserRoleDto {
  @IsEnum(UserRoleDto)
  role: UserRoleDto;
}

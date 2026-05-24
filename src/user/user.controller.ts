import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  Req,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UsersService } from './user.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';

@UsePipes(new ValidationPipe({ whitelist: true }))
@Controller('users')
@UseGuards(AuthGuard('jwt'))
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  async getProfile(@Req() req) {
    const userId = req.user.userId;
    return this.usersService.findById(userId);
  }

  @Get('team')
  async getCompanyUsers(@Req() req) {
    return this.usersService.getCompanyUsers(req.user.companyId);
  }

  @UseGuards(RolesGuard)
  @Roles('admin')
  @Post('team')
  async addUser(@Req() req, @Body() data: CreateUserDto) {
    return this.usersService.addUserToCompany(req.user.companyId, data);
  }

  @UseGuards(RolesGuard)
  @Roles('admin')
  @Patch('team/:userId/role')
  async updateRole(
    @Req() req,
    @Param('userId') userId: string,
    @Body() data: UpdateUserRoleDto,
  ) {
    return this.usersService.updateUserRole(
      userId,
      req.user.companyId,
      data.role,
    );
  }

  @UseGuards(RolesGuard)
  @Roles('admin')
  @Delete('team/:userId')
  async removeUser(@Req() req, @Param('userId') userId: string) {
    return this.usersService.removeUserFromCompany(
      userId,
      req.user.companyId,
    );
  }
}

import { Controller, Get, UseGuards, Req } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UsersService } from './user.service';

@Controller('users')
@UseGuards(AuthGuard('jwt')) // Toutes les routes sont protégées
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  async getProfile(@Req() req) {
    const userId = req.user.userId; // récupéré depuis JwtStrategy.validate()
    return this.usersService.findById(userId);
  }
}

import { Body, Controller, Post, HttpException, HttpStatus, UsePipes, ValidationPipe , Patch  } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto'
import { UpdateUserDto } from './dto/update.dto'
import { Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';



@UsePipes(new ValidationPipe({ whitelist: true }))
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body() data: RegisterDto) {
    try {
      return await this.authService.register(data);
    } catch (err) {
      console.error(err);
      throw new HttpException('Registration failed', HttpStatus.BAD_REQUEST);
    }
  }

  @Post('login')
  async login(@Body() data: LoginDto) {
    try {
      return await this.authService.login(data); 
    } catch (err) {
      console.error(err);
      throw new HttpException('Invalid credentials', HttpStatus.UNAUTHORIZED);
    }
  }

  @UseGuards(AuthGuard('jwt'))
  @Patch('update')
  async updateProfile(@Req() req, @Body() data: UpdateUserDto) {
    try {
      const userId = req.user.userId; // 👈 corriger ici
      return await this.authService.updateUser(userId, data);
    } catch (err) {
      console.error(err);
      throw new HttpException('Update failed', HttpStatus.BAD_REQUEST);
    }
  }


  @UseGuards(AuthGuard('jwt'))
  @Get('me')
  async getProfile(@Req() req) {
    return this.authService.getProfile(req.user.userId); 
  }




}

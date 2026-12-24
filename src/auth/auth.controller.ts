import {
  Body, Controller, Post, UsePipes, ValidationPipe,
  Patch, Get, Req, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { UpdateUserDto } from './dto/update.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import {
  LoginWithPinDto,
  RegisterWithPhoneDto,
  RequestPhoneOtpDto,
  ResetPinDto,
  UpdateBiometricDto,
  VerifyPhoneOtpDto,
} from './dto/phone-auth.dto';
import { Public } from './decorators/public.decorator';
import { AuthenticatedRequest } from '../common/types/authenticated-request';

@ApiTags('auth')
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiOperation({ summary: 'Demander un OTP SMS' })
  @Public()
  @Post('phone/otp/request')
  async requestPhoneOtp(@Body() data: RequestPhoneOtpDto) {
    return this.authService.requestPhoneOtp(data);
  }

  @ApiOperation({ summary: 'Verifier un OTP SMS' })
  @Public()
  @Post('phone/otp/verify')
  async verifyPhoneOtp(@Body() data: VerifyPhoneOtpDto) {
    return this.authService.verifyPhoneOtp(data);
  }

  @ApiOperation({ summary: 'Inscription par telephone, OTP et PIN' })
  @Public()
  @Post('phone/register')
  async registerWithPhone(@Body() data: RegisterWithPhoneDto) {
    return this.authService.registerWithPhone(data);
  }

  @ApiOperation({ summary: 'Connexion quotidienne par PIN' })
  @Public()
  @Post('phone/login/pin')
  async loginWithPin(@Body() data: LoginWithPinDto) {
    return this.authService.loginWithPin(data);
  }

  @ApiOperation({ summary: 'Connexion sur nouveau telephone par OTP et PIN' })
  @Public()
  @Post('phone/login/new-device')
  async loginNewDevice(@Body() data: LoginWithPinDto) {
    return this.authService.loginWithPin(data, true);
  }

  @ApiOperation({ summary: 'Reinitialiser le PIN par OTP SMS' })
  @Public()
  @Post('phone/pin/reset')
  async resetPin(@Body() data: ResetPinDto) {
    return this.authService.resetPin(data);
  }

  @ApiOperation({ summary: 'Rafraîchir le token d\'accès' })
  @Public()
  @Post('refresh')
  async refresh(@Body() data: RefreshTokenDto) {
    return this.authService.refreshAccessToken(data.refreshToken, data.deviceId);
  }

  @ApiOperation({ summary: 'Mettre à jour le profil' })
  @ApiBearerAuth('JWT')
  @UseGuards(AuthGuard('jwt'))
  @Patch('update')
  async updateProfile(@Req() req: AuthenticatedRequest, @Body() data: UpdateUserDto) {
    return this.authService.updateUser(req.user.userId, data);
  }

  @ApiOperation({ summary: 'Activer ou desactiver la biometrie cote application' })
  @ApiBearerAuth('JWT')
  @UseGuards(AuthGuard('jwt'))
  @Patch('phone/biometric')
  async updateBiometric(
    @Req() req: AuthenticatedRequest,
    @Body() data: UpdateBiometricDto,
  ) {
    return this.authService.updateBiometric(req.user.userId, data);
  }

  @ApiOperation({ summary: 'Profil connecté' })
  @ApiBearerAuth('JWT')
  @UseGuards(AuthGuard('jwt'))
  @Get('me')
  async getProfile(@Req() req: AuthenticatedRequest) {
    return this.authService.getProfile(req.user.userId);
  }

  @ApiOperation({ summary: 'Déconnexion' })
  @ApiBearerAuth('JWT')
  @UseGuards(AuthGuard('jwt'))
  @Post('logout')
  async logout(@Req() req: AuthenticatedRequest, @Body() data?: RefreshTokenDto) {
    return this.authService.logout(req.user.userId, data?.refreshToken);
  }

  @ApiOperation({ summary: 'Déconnexion d\'un appareil spécifique (efface le compte local)' })
  @ApiBearerAuth('JWT')
  @UseGuards(AuthGuard('jwt'))
  @Post('logout-device')
  async logoutDevice(@Req() req: AuthenticatedRequest, @Body() data: RefreshTokenDto) {
    if (!data.deviceId) {
      return this.authService.logout(req.user.userId, data.refreshToken);
    }
    return this.authService.logoutDevice(req.user.userId, data.deviceId);
  }
}

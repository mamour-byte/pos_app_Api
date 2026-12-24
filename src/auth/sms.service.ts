import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly config: ConfigService) {}

  async sendOtp(phoneNumber: string, code: string) {
    const provider = this.config.get<string>('SMS_PROVIDER') ?? 'console';

    if (provider !== 'console') {
      this.logger.warn(
        `SMS provider "${provider}" is not implemented yet. OTP not sent to ${phoneNumber}.`,
      );
      return;
    }

    this.logger.log(`[DEV SMS] Code OTP pour ${phoneNumber}: ${code}`);
  }
}

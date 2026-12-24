import {
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import axios from 'axios';
import { createHmac, timingSafeEqual } from 'crypto';

@Injectable()
export class WaveService {
  private readonly apiKey = process.env.WAVE_API_KEY;
  private readonly webhookSecret = process.env.WAVE_WEBHOOK_SECRET;
  private readonly baseUrl = 'https://api.wave.com/v1';
  private readonly successUrl = process.env.WAVE_SUCCESS_URL;
  private readonly errorUrl = process.env.WAVE_ERROR_URL;

  async initiatePayment(options: {
    phoneNumber?: string;
    amount: number;
    description?: string;
    clientReference: string;
  }) {
    try {
      if (!this.apiKey) {
        throw new InternalServerErrorException('WAVE_API_KEY est manquant');
      }
      if (!this.successUrl || !this.errorUrl) {
        throw new InternalServerErrorException('WAVE_SUCCESS_URL et WAVE_ERROR_URL sont requis');
      }

      const payload = {
        amount: options.amount.toString(),
        currency: 'XOF',
        error_url: this.errorUrl,
        success_url: this.successUrl,
        client_reference: options.clientReference,
      };

      const response = await axios.post(
        `${this.baseUrl}/checkout/sessions`,
        payload,
        {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          maxBodyLength: 10_000,
          maxContentLength: 100_000,
          timeout: 10_000,
        },
      );

      const result = response.data;

      return {
        success: true,
        waveLaunchUrl: result.wave_launch_url,
        sessionId: result.id,
      };
    } catch (error) {
      throw new InternalServerErrorException(
        'Echec de creation de session Wave',
      );
    }
  }

  verifyWebhookRequest(options: {
    rawBody?: Buffer;
    waveSignature?: string;
    authorization?: string;
  }) {
    if (!this.webhookSecret) {
      throw new InternalServerErrorException(
        'WAVE_WEBHOOK_SECRET est manquant',
      );
    }

    const rawBody = options.rawBody?.toString('utf8') ?? '';
    if (!rawBody) {
      throw new UnauthorizedException('Webhook Wave sans corps brut');
    }

    if (options.authorization) {
      const providedSecret = options.authorization
        .replace(/^Bearer\s+/i, '')
        .trim();

      if (providedSecret === this.webhookSecret) {
        return;
      }
    }

    if (!options.waveSignature) {
      throw new UnauthorizedException('Signature Wave manquante');
    }

    const signatureParts = options.waveSignature
      .split(',')
      .map((part) => part.trim());
    const timestamp = signatureParts
      .find((part) => part.startsWith('t='))
      ?.slice(2);
    const signatures = signatureParts
      .filter((part) => part.startsWith('v1='))
      .map((part) => part.slice(3));

    if (!timestamp || signatures.length === 0) {
      throw new UnauthorizedException('Signature Wave invalide');
    }

    const timestampMs = Number(timestamp) * 1000;
    if (
      !Number.isFinite(timestampMs) ||
      Math.abs(Date.now() - timestampMs) > 5 * 60 * 1000
    ) {
      throw new UnauthorizedException('Signature Wave expiree');
    }

    const signedPayload = `${timestamp}${rawBody}`;
    const expectedSignature = createHmac('sha256', this.webhookSecret)
      .update(signedPayload)
      .digest('hex');

    const hasMatchingSignature = signatures.some((signature) => {
      const expectedBuffer = Buffer.from(expectedSignature, 'hex');
      const receivedBuffer = Buffer.from(signature, 'hex');

      return (
        expectedBuffer.length === receivedBuffer.length &&
        timingSafeEqual(expectedBuffer, receivedBuffer)
      );
    });

    if (!hasMatchingSignature) {
      throw new UnauthorizedException('Signature Wave invalide');
    }
  }
}

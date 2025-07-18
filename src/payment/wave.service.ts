import { Injectable, InternalServerErrorException } from '@nestjs/common';
import axios from 'axios';

@Injectable()
export class WaveService {
  private readonly apiKey = process.env.WAVE_API_KEY;
  private readonly baseUrl = 'https://api.wave.com/v1';

  async initiatePayment(options: {
    phoneNumber?: string; // pas forcément nécessaire avec checkout
    amount: number;
    description?: string;
    clientReference: string;
  }) {
    try {
      const payload = {
        amount: options.amount.toString(),
        currency: 'XOF',
        error_url: 'https://tonapp.com/paiement-echoue',
        success_url: 'https://tonapp.com/paiement-reussi',
        client_reference: options.clientReference,
      };

      const response = await axios.post(`${this.baseUrl}/checkout/sessions`, payload, {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
      });

      const result = response.data;

      return {
        success: true,
        waveLaunchUrl: result.wave_launch_url,
        sessionId: result.id,
      };
    } catch (error) {
      console.error('Erreur Wave:', error?.response?.data || error.message);
      throw new InternalServerErrorException('Échec de création de session Wave');
    }
  }
}

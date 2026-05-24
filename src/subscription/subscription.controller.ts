import {
  Controller,
  Post,
  UseGuards,
  Req,
  Get,
  Body,
  BadRequestException,
  HttpCode,
  Patch,
  Param,
  Headers,
  UnauthorizedException,
  RawBodyRequest,
} from '@nestjs/common';
import { SubscriptionService } from './subscription.service';
import { AuthGuard } from '@nestjs/passport';
import * as crypto from 'crypto';
import { Request } from 'express';

type PlanType = 'monthly' | 'quarterly' | 'yearly';
type PaymentMethod = 'wave' | 'orange_money';
type SubscriptionStatus = 'active' | 'expired' | 'suspended' | 'cancelled';

@Controller('subscription')
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @UseGuards(AuthGuard('jwt'))
  @Get('status')
  async checkStatus(@Req() req) {
    return await this.subscriptionService.checkSubscriptionStatus(
      req.user.userId,
    );
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('subscribe')
  async subscribe(
    @Req() req,
    @Body()
    body: {
      planType: string;
      paymentMethod: string;
      phoneNumber: string;
    },
  ) {
    const { planType, paymentMethod, phoneNumber } = body;
    if (!planType || !paymentMethod || !phoneNumber) {
      throw new BadRequestException(
        'planType, paymentMethod et phoneNumber sont requis',
      );
    }

    const validPlans: PlanType[] = ['monthly', 'quarterly', 'yearly'];
    const validMethods: PaymentMethod[] = ['wave', 'orange_money'];

    if (!validPlans.includes(planType as PlanType)) {
      throw new BadRequestException('planType invalide');
    }

    if (!validMethods.includes(paymentMethod as PaymentMethod)) {
      throw new BadRequestException('Méthode de paiement invalide');
    }

    const userId = req.user?.userId;
    if (!userId)
      throw new BadRequestException('Utilisateur non authentifié correctement');

    return this.subscriptionService.renewSubscription(
      userId,
      planType as PlanType,
      paymentMethod as PaymentMethod,
      phoneNumber,
    );
  }

  // Webhook Wave — PAS de JWT auth, sécurisé par signature HMAC
  @Post('wave-callback')
  @HttpCode(200)
  async handleWaveCallback(
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
    @Headers('wave-signature') signature?: string,
  ) {
    const webhookSecret = process.env.WAVE_WEBHOOK_SECRET;

    if (webhookSecret) {
      if (!signature) {
        throw new UnauthorizedException('Signature Wave manquante.');
      }

      const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(body));
      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(rawBody)
        .digest('hex');

      if (
        !crypto.timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(expectedSignature),
        )
      ) {
        throw new UnauthorizedException('Signature Wave invalide.');
      }
    }

    return this.subscriptionService.handleWaveCallback(body);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('suspend')
  async suspend(@Req() req) {
    return this.subscriptionService.suspendSubscription(req.user.companyId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('reactivate')
  async reactivate(@Req() req) {
    return this.subscriptionService.reactivateSubscription(req.user.companyId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('history')
  async getSubscriptionHistory(@Req() req) {
    return this.subscriptionService.getSubscriptionHistory(req.user.userId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('stats')
  async getSubscriptionStats(@Req() req) {
    return this.subscriptionService.getSubscriptionStats(req.user.companyId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('update-status')
  async updateStatus(
    @Body() body: { subscriptionId: string; newStatus: SubscriptionStatus },
  ) {
    const { subscriptionId, newStatus } = body;

    if (!subscriptionId || !newStatus) {
      throw new BadRequestException('subscriptionId et newStatus sont requis');
    }

    return this.subscriptionService.updateSubscriptionStatus(
      subscriptionId,
      newStatus,
    );
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('expire-outdated')
  async checkAndExpireSubscriptions() {
    return this.subscriptionService.checkAndExpireSubscriptions();
  }
}

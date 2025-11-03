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
} from '@nestjs/common';
import { SubscriptionService } from './subscription.service';
import { AuthGuard } from '@nestjs/passport';

type PlanType = 'monthly' | 'quarterly' | 'yearly';
type PaymentMethod = 'wave' | 'orange_money';
type SubscriptionStatus = 'active' | 'expired' | 'suspended' | 'cancelled';

@Controller('subscription')
@UseGuards(AuthGuard('jwt'))
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  // ✅ Vérifier le statut actuel
  @Get('status')
  async checkStatus(@Req() req) {
    return await this.subscriptionService.checkSubscriptionStatus(req.user.id);
  }

  // ✅ S’abonner ou renouveler
  @Post('subscribe')
  async subscribe(@Req() req, @Body() body: {
    planType: string;
    paymentMethod: string;
    phoneNumber: string;
  }) {
    const { planType, paymentMethod, phoneNumber } = body;
    if (!planType || !paymentMethod || !phoneNumber) {
      throw new BadRequestException('planType, paymentMethod et phoneNumber sont requis');
    }

    const validPlans: PlanType[] = ['monthly', 'quarterly', 'yearly'];
    const validMethods: PaymentMethod[] = ['wave', 'orange_money'];

    if (!validPlans.includes(planType as PlanType)) {
      throw new BadRequestException('planType invalide');
    }

    if (!validMethods.includes(paymentMethod as PaymentMethod)) {
      throw new BadRequestException('Méthode de paiement invalide');
    }

    // Normaliser l'ID utilisateur (plusieurs conventions possibles dans le projet)
    const userId = req.user?.id || req.user?.userId;
    if (!userId) throw new BadRequestException('Utilisateur non authentifié correctement');

    return this.subscriptionService.renewSubscription(
      userId,
      planType as PlanType,
      paymentMethod as PaymentMethod,
      phoneNumber
    );
  }

  // ✅ Callback de paiement Wave
  @Post('wave-callback')
  @HttpCode(200)
  async handleWaveCallback(@Body() body: any) {
    return this.subscriptionService.handleWaveCallback(body);
  }

  // ✅ Suspendre une souscription
    @Post('suspend')
  async suspend(@Req() req) {
    return this.subscriptionService.suspendSubscription(req.user.companyId);
  }

  // ✅ Réactiver une souscription
  @Post('reactivate')
  async reactivate(@Req() req) {
    return this.subscriptionService.reactivateSubscription(req.user.companyId);
  }


  // ✅ Historique des abonnements d’un utilisateur
  @Get('history')
  async getSubscriptionHistory(@Req() req) {
    return this.subscriptionService.getSubscriptionHistory(req.user.userId);
  }

  // ✅ Statistiques sur les abonnements d’une entreprise
  @Get('stats')
  async getSubscriptionStats(@Req() req) {
    return this.subscriptionService.getSubscriptionStats(req.user.companyId);
  }

  // ✅ Mettre à jour manuellement le statut
  @Post('update-status')
  async updateStatus(@Body() body: {
    subscriptionId: string;
    newStatus: SubscriptionStatus;
  }) {
    const { subscriptionId, newStatus } = body;

    if (!subscriptionId || !newStatus) {
      throw new BadRequestException('subscriptionId et newStatus sont requis');
    }

    return this.subscriptionService.updateSubscriptionStatus(subscriptionId, newStatus);
  }

  // ✅ Cron job (ou manuel) pour expirer les abonnements dépassés
  @Post('expire-outdated')
  async checkAndExpireSubscriptions() {
    return this.subscriptionService.checkAndExpireSubscriptions();
  }

  // @Post('check-expired')
  // async triggerExpirationCheck() {
  //   return this.subscriptionService.checkAndExpireSubscriptions();
  // }
}

import {
  BadRequestException, Body, Controller, Get,
  Headers, HttpCode, Post, Req, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { AdminGuard } from '../auth/guards/admin.guard';
import { SubscriptionService } from './subscription.service';
import {
  PURCHASABLE_PLANS,
  getSubscriptionPlanAmount,
  getSubscriptionPlanLimits,
  getSubscriptionPlanDisplayName,
} from './subscription-plan.config';

type PlanType = 'solo_monthly' | 'solo_yearly' | 'business_monthly' | 'business_quarterly' | 'business_yearly';
type PaymentMethod = 'wave' | 'orange_money';
type SubscriptionStatus = 'active' | 'expired' | 'suspended' | 'cancelled';

type AuthenticatedRequest = Request & {
  rawBody?: Buffer;
  user: {
    userId: string;
    companyId: string;
    role?: string;
  };
};

@ApiTags('subscription')
@ApiBearerAuth('JWT')
@Controller('subscription')
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @ApiOperation({ summary: 'Liste des plans disponibles (public)' })
  @Public()
  @Get('plans')
  getPlans() {
    return PURCHASABLE_PLANS.map((plan) => ({
      plan,
      displayName: getSubscriptionPlanDisplayName(plan),
      amount: getSubscriptionPlanAmount(plan),
      limits: getSubscriptionPlanLimits(plan),
    }));
  }

  @ApiOperation({ summary: 'Statut de l\'abonnement' })
  @Get('status')
  async checkStatus(@Req() req: AuthenticatedRequest) {
    return this.subscriptionService.checkSubscriptionStatus(req.user.companyId);
  }

  @ApiOperation({ summary: 'Souscrire / renouveler un abonnement' })
  @Post('subscribe')
  async subscribe(
    @Req() req: AuthenticatedRequest,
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

    const validPlans: PlanType[] = ['solo_monthly', 'solo_yearly', 'business_monthly', 'business_quarterly', 'business_yearly'];
    const validMethods: PaymentMethod[] = ['wave', 'orange_money'];

    if (!validPlans.includes(planType as PlanType)) {
      throw new BadRequestException('planType invalide');
    }

    if (!validMethods.includes(paymentMethod as PaymentMethod)) {
      throw new BadRequestException('Methode de paiement invalide');
    }

    return this.subscriptionService.renewSubscription(
      req.user,
      planType as PlanType,
      paymentMethod as PaymentMethod,
      phoneNumber,
    );
  }

  @ApiOperation({ summary: 'Callback Wave (webhook public)' })
  @Public()
  @Post('wave-callback')
  @HttpCode(200)
  async handleWaveCallback(
    @Req() req: Request & { rawBody?: Buffer },
    @Body() body: any,
    @Headers('wave-signature') waveSignature?: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.subscriptionService.handleWaveCallback({
      body,
      rawBody: req.rawBody,
      waveSignature,
      authorization,
    });
  }

  @ApiOperation({ summary: 'Statut du dernier paiement' })
  @Get('payment-status')
  async checkPaymentStatus(@Req() req: AuthenticatedRequest) {
    return this.subscriptionService.getLatestPaymentStatus(req.user.companyId);
  }

  @ApiOperation({ summary: 'Suspendre l\'abonnement (admin)' })
  @UseGuards(AdminGuard)
  @Post('suspend')
  async suspend(@Req() req: AuthenticatedRequest) {
    return this.subscriptionService.suspendSubscription(req.user.companyId);
  }

  @ApiOperation({ summary: 'Réactiver l\'abonnement (admin)' })
  @UseGuards(AdminGuard)
  @Post('reactivate')
  async reactivate(@Req() req: AuthenticatedRequest) {
    return this.subscriptionService.reactivateSubscription(req.user.companyId);
  }

  @ApiOperation({ summary: 'Historique des abonnements' })
  @Get('history')
  async getSubscriptionHistory(@Req() req: AuthenticatedRequest) {
    return this.subscriptionService.getSubscriptionHistory(req.user.companyId);
  }

  @ApiOperation({ summary: 'Statistiques abonnements (admin)' })
  @UseGuards(AdminGuard)
  @Get('stats')
  async getSubscriptionStats(@Req() req: AuthenticatedRequest) {
    return this.subscriptionService.getSubscriptionStats(req.user.companyId);
  }

  @ApiOperation({ summary: 'Mettre à jour le statut d\'un abonnement (admin)' })
  @UseGuards(AdminGuard)
  @Post('update-status')
  async updateStatus(
    @Req() req: AuthenticatedRequest,
    @Body()
    body: {
      subscriptionId: string;
      newStatus: SubscriptionStatus;
    },
  ) {
    const { subscriptionId, newStatus } = body;

    if (!subscriptionId || !newStatus) {
      throw new BadRequestException('subscriptionId et newStatus sont requis');
    }

    return this.subscriptionService.updateSubscriptionStatus(
      subscriptionId,
      newStatus,
      req.user.companyId,
    );
  }

  @ApiOperation({ summary: 'Expirer les abonnements dépassés (admin)' })
  @UseGuards(AdminGuard)
  @Post('expire-outdated')
  async checkAndExpireSubscriptions(@Req() req: AuthenticatedRequest) {
    return this.subscriptionService.checkAndExpireSubscriptions(
      req.user.companyId,
    );
  }
}

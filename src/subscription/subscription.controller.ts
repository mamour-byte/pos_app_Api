import { Controller, Post, UseGuards, Req, Get, Body, BadRequestException,HttpCode } from '@nestjs/common';
import { SubscriptionService } from './subscription.service';
import { AuthGuard } from '@nestjs/passport';

type PlanType = 'monthly' | 'quarterly' | 'yearly';
type PaymentMethod = 'wave' | 'orange_money';

@Controller('subscription')
@UseGuards(AuthGuard('jwt'))
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @Get('status')
  async checkStatus(@Req() req) {
    return await this.subscriptionService.checkSubscriptionStatus(req.user.id);
  }

  @UseGuards(AuthGuard('jwt'))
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

    return this.subscriptionService.renewSubscription(
      req.user.userId,
      planType as PlanType,
      paymentMethod as PaymentMethod,
      phoneNumber
    );
  }


  // subscription.controller.ts
  @Post('wave-callback')
  @HttpCode(200)
  async handleWaveCallback(@Body() body: any) {
    return this.subscriptionService.handleWaveCallback(body);
  }


  // @Post('update-status')
  // async updateStatus(@Req() req, @Body() body: { subscriptionId: string, newStatus: 'active' | 'expired' | 'suspended' | 'cancelled' }) {
  //   const { subscriptionId, newStatus } = body;

  //   if (!subscriptionId || !newStatus) {
  //     throw new BadRequestException('subscriptionId et newStatus sont requis');
  //   }

  //   return this.subscriptionService.updateSubscriptionStatus(subscriptionId, newStatus);
  // }
  

}

import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { WaveService } from '../payment/wave.service';
// import { OrangeMoneyService } from '../payment/orange-money.service';

@Injectable()
export class SubscriptionService {
  constructor(
    private prisma: PrismaService,
    private waveService: WaveService,
    // private orangeMoneyService: OrangeMoneyService,
  ) {}

  /**
   * Vérifie le statut de souscription de l'utilisateur
   */
  async checkSubscriptionStatus(userId: string) {
    const subscription = await this.prisma.subscription.findFirst({
      where: {
        userId,
        status: 'active',
      },
    });

    if (!subscription) {
      return { isActive: false, reason: 'no_subscription' };
    }

    const now = new Date();
    const endDate = new Date(subscription.endDate);
    const gracePeriodEnd = new Date(
      endDate.getTime() + subscription.gracePeriodDays * 24 * 60 * 60 * 1000,
    );

    if (now > gracePeriodEnd) {
      await this.updateSubscriptionStatus(subscription.id, 'expired');
      return { isActive: false, reason: 'expired' };
    }

    if (now > endDate) {
      return {
        isActive: true,
        inGracePeriod: true,
        daysLeft: Math.ceil((gracePeriodEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
      };
    }

    return { isActive: true, inGracePeriod: false };
  }

  /**
   * Renouvelle ou crée une nouvelle souscription
   */
  async renewSubscription(
    userId: string,
    plan: 'monthly' | 'quarterly' | 'yearly',
    paymentMethod: 'wave' | 'orange_money',
    phoneNumber: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) throw new BadRequestException('Utilisateur non trouvé');

    const companyId = user.companyId;
    const amount = this.getPlanAmount(plan);
    const startDate = new Date();
    const endDate = this.getEndDateFromPlan(plan);

    const clientReference = `wave-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    // Créer une nouvelle souscription
    const subscription = await this.prisma.subscription.create({
      data: {
        userId,
        companyId,
        plan,
        amount,
        status: 'active',
        startDate,
        endDate,
        gracePeriodDays: 5,
        
      },
    });

    // Créer un paiement associé
    const payment = await this.prisma.payment.create({
      data: {
        subscriptionId: subscription.id,
        paymentMethod,
        phoneNumber,
        amount,
        status: 'pending',
        transactionReference: clientReference, // Référence pour le suivi
      },
    });

    // Lancer le paiement (ex: Wave)
    let paymentResult;
    switch (paymentMethod) {
      case 'wave':
        paymentResult = await this.waveService.initiatePayment({
          phoneNumber,
          amount,
          description: `Paiement de souscription ${plan}`,
          clientReference,
        });
        break;

      // case 'orange_money':
      //   paymentResult = await this.orangeMoneyService.initiatePayment(phoneNumber, amount);
      //   break;

      default:
        throw new BadRequestException('Méthode de paiement non supportée');
    }

    return { subscription, payment, paymentResult };
  }

  /**
   * Met à jour le statut d'une souscription
   */
  async updateSubscriptionStatus(subscriptionId: string, newStatus: 'active' | 'expired' | 'suspended' | 'cancelled') {
    return this.prisma.subscription.update({
      where: { id: subscriptionId },
      data: { status: newStatus },
    });
  }

  /**
   * Retourne le montant selon le plan
   */
  getPlanAmount(plan: 'monthly' | 'quarterly' | 'yearly'): number {
    switch (plan) {
      case 'monthly':
        return 500;
      case 'quarterly':
        return 1300;
      case 'yearly':
        return 5000;
      default:
        throw new Error('Type de plan non valide');
    }
  }

  /**
   * Calcule la date de fin selon le plan
   */
  getEndDateFromPlan(plan: 'monthly' | 'quarterly' | 'yearly'): Date {
    const now = new Date();
    switch (plan) {
      case 'monthly':
        return new Date(now.setMonth(now.getMonth() + 1));
      case 'quarterly':
        return new Date(now.setMonth(now.getMonth() + 3));
      case 'yearly':
        return new Date(now.setFullYear(now.getFullYear() + 1));
      default:
        throw new Error('Plan inconnu');
    }
  }



  async handleWaveCallback(body: any) {
    const waveResult = body?.result?.[0];
    if (!waveResult) {
      throw new BadRequestException('Données invalides');
    }

    const clientRef = waveResult.client_reference;
    const paymentStatus = waveResult.payment_status; // "succeeded", "failed"...
    const transactionId = waveResult.transaction_id;

    const payment = await this.prisma.payment.findFirst({
      where: {
        transactionReference: clientRef,
      },
      include: {
        subscription: true,
      },
    });

    if (!payment) {
      throw new NotFoundException('Paiement introuvable');
    }

    const newStatus = paymentStatus === 'succeeded' ? 'completed' : 'failed';

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: newStatus,
        transactionReference: transactionId, // facultatif, tu peux mettre à jour si différent
      },
    });

    if (newStatus === 'completed') {
      await this.prisma.subscription.update({
        where: { id: payment.subscriptionId },
        data: { status: 'active' },
      });
    }

    return { received: true, status: newStatus };
  }


}

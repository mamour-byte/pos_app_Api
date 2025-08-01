import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../../prisma/prisma.service';
import { WaveService } from '../payment/wave.service';
// import { OrangeMoneyService } from '../payment/orange-money.service';

@Injectable()
export class SubscriptionService {
  constructor(
    private prisma: PrismaService,
    private waveService: WaveService, // pour gestion paiement Wave
    // private orangeMoneyService: OrangeMoneyService, // à activer si besoin
  ) {}



  /**
   * Vérifie le statut de souscription d’un utilisateur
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
        daysLeft: Math.ceil(
          (gracePeriodEnd.getTime() - now.getTime()) /
            (1000 * 60 * 60 * 24),
        ),
      };
    }

    return {
      isActive: true,
      inGracePeriod: false,
      daysLeft: Math.ceil(
        (endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      ),
    };
  }

  /**
   * Crée ou renouvelle une souscription et initie un paiement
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

    if (!user) {
      throw new BadRequestException('Utilisateur non trouvé');
    }

    const now = new Date();

    const existingSub = await this.prisma.subscription.findFirst({
      where: {
        userId,
        status: 'active',
        endDate: {
          gt: now, // ✅ toujours en cours
        },
      },
    });

    if (existingSub) {
      throw new BadRequestException('Un abonnement actif existe déjà.');
    }


    const companyId = user.companyId;
    const amount = this.getPlanAmount(plan);
    const startDate = new Date();
    const endDate = this.getEndDateFromPlan(plan, startDate);
    const clientReference = `sub-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    // Créer la souscription
    const subscription = await this.prisma.subscription.create({
      data: {
        userId,
        companyId,
        plan,
        amount,
        startDate,
        endDate,
        status: 'active',
        gracePeriodDays: 5,
      },
    });

    // Créer le paiement associé
    const payment = await this.prisma.payment.create({
      data: {
        subscriptionId: subscription.id,
        paymentMethod,
        phoneNumber,
        amount,
        status: 'pending',
        transactionReference: clientReference,
      },
    });

    // Traitement selon méthode de paiement
    let paymentResult;
    switch (paymentMethod) {
      case 'wave':
        paymentResult = await this.waveService.initiatePayment({
          phoneNumber,
          amount,
          description: `Souscription ${plan}`,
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
  async updateSubscriptionStatus(
    subscriptionId: string,
    newStatus: 'active' | 'expired' | 'suspended' | 'cancelled',
  ) {
    return this.prisma.subscription.update({
      where: { id: subscriptionId },
      data: { status: newStatus },
    });
  }

  /**
   * Retourne le montant selon le type de plan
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
   * Calcule la date de fin selon le type de plan
   */
  private getEndDateFromPlan(plan: 'monthly' | 'quarterly' | 'yearly', startDate: Date = new Date()): Date {
    const endDate = new Date(startDate);
    switch (plan) {
      case 'monthly':
        endDate.setMonth(endDate.getMonth() + 1);
        break;
      case 'quarterly':
        endDate.setMonth(endDate.getMonth() + 3);
        break;
      case 'yearly':
        endDate.setFullYear(endDate.getFullYear() + 1);
        break;
      default:
        throw new Error('Type de plan non valide');
    }
    return endDate;
  }

  private getPlanDuration(planType: string): number {
    switch (planType) {
      case 'monthly':
        return 1;
      case 'quarterly':
        return 3;
      case 'yearly':
        return 12;
      default:
        throw new Error('Type de plan inconnu');
    }
  }


  async handleWaveCallback(body: any) {
    const waveResult = body?.result?.[0];

    if (!waveResult) {
      throw new BadRequestException('Données invalides');
    }

    const clientRef = waveResult.client_reference;
    const paymentStatus = waveResult.payment_status;
    const transactionId = waveResult.transaction_id;

    const payment = await this.prisma.payment.findFirst({
      where: { transactionReference: clientRef },
      include: { subscription: true },
    });

    if (!payment) {
      throw new NotFoundException('Paiement introuvable');
    }

    const newStatus = paymentStatus === 'succeeded' ? 'completed' : 'failed';

    // ✅ 1. Mise à jour du statut du paiement
    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: newStatus,
        transactionReference: transactionId,
      },
    });

    // ✅ 2. Réactivation de l’abonnement si paiement réussi
    if (newStatus === 'completed') {
      const today = new Date();
      const previousEnd = payment.subscription.endDate;

      const duration = this.getPlanDuration(payment.subscription.plan);
      const newStartDate = today > previousEnd ? today : previousEnd;
      const newEndDate = new Date(newStartDate);
      newEndDate.setMonth(newEndDate.getMonth() + duration);

      await this.prisma.subscription.update({
        where: { id: payment.subscriptionId },
        data: {
          status: 'active',
          startDate: newStartDate,
          endDate: newEndDate,
        },
      });
    }

    return { received: true, status: newStatus };
  }


  /**
   * Suspendre une souscription
   */
  async suspendSubscription(companyId: string) {
    return this.prisma.subscription.updateMany({
      where: { companyId, status: 'active' },
      data: { status: 'suspended' },
    });
  }

  /**
   * Réactiver une souscription suspendue
   */
  async reactivateSubscription(companyId: string) {
    return this.prisma.subscription.updateMany({
      where: {
        companyId,
        status: { in: ['suspended', 'expired'] },
        endDate: { gte: new Date() }, // Toujours valide
      },
      data: { status: 'active' },
    });
  }



  /**
   * Récupérer l'historique des souscriptions d'un utilisateur
   */
  async getSubscriptionHistory(userId: string) {
    return this.prisma.subscription.findMany({
      where: { userId },
      orderBy: { startDate: 'desc' },
    });
  }


  /**
   * Récupérer les statistiques de souscription pour une entreprise
   */
  async getSubscriptionStats(companyId: string) {
    const total = await this.prisma.subscription.count({
      where: { companyId },
    });

    const active = await this.prisma.subscription.count({
      where: { companyId, status: 'active' },
    });

    const expired = await this.prisma.subscription.count({
      where: { companyId, status: 'expired' },
    });

    const totalRevenue = await this.prisma.subscription.aggregate({
      where: { companyId },
      _sum: { amount: true },
    });

    return {
      total,
      active,
      expired,
      totalRevenue: totalRevenue._sum.amount || 0,
    };
  }

  // 🔁 Tâche CRON qui s'exécute chaque jour à minuit & on verifie la subscription
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
    async checkAndExpireSubscriptions() {
      const now = new Date();

      const expiredSubs = await this.prisma.subscription.updateMany({
        where: {
          endDate: { lt: now },
          status: 'active',
        },
        data: {
          status: 'expired',
        },
      });

      console.log(`[CRON] ${new Date().toISOString()}: ${expiredSubs.count} abonnements expirés.`);
    }




}

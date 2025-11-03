import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { WaveService } from '../payment/wave.service';

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    private prisma: PrismaService,
    private waveService: WaveService,
  ) {}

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
    const existingSubs = await this.prisma.subscription.findMany({
      where: {
        userId,
        status: { in: ['active', 'suspended'] },
      },
      orderBy: { endDate: 'desc' },
      take: 1,
    });

    if (existingSubs.length > 0) {
      const latestSub = existingSubs[0];
      
      const pendingPayment = await this.prisma.payment.findFirst({
        where: {
          subscriptionId: latestSub.id,
          status: 'pending',
        },
      });

      if (pendingPayment) {
        throw new BadRequestException(
          'Un paiement est déjà en cours de traitement pour votre abonnement.'
        );
      }

      if (new Date(latestSub.endDate) > now) {
        if (latestSub.status === 'active') {
          throw new BadRequestException(
            'Vous avez déjà un abonnement actif en cours.'
          );
        } else if (latestSub.status === 'suspended') {
          throw new BadRequestException(
            'Votre abonnement est actuellement suspendu. Veuillez contacter le support.'
          );
        }
      }
    }

    const companyId = user.companyId;
    const amount = this.getPlanAmount(plan);
    const startDate = new Date();
    const endDate = this.getEndDateFromPlan(plan, startDate);
    const clientReference = `sub_${Date.now()}_${userId}_${Math.random().toString(36).substr(2, 9)}`;

    let result;
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const activeCount = await tx.subscription.count({
          where: {
            userId,
            status: { in: ['active', 'suspended'] },
            endDate: { gt: now },
          },
        });

        if (activeCount > 0) {
          throw new Error('DUPLICATE_SUBSCRIPTION');
        }

        const subscription = await tx.subscription.create({
          data: {
            userId,
            companyId,
            plan,
            amount,
            startDate,
            endDate,
            status: 'suspended',
            gracePeriodDays: 5,
          },
        });

        const payment = await tx.payment.create({
          data: {
            subscriptionId: subscription.id,
            paymentMethod,
            phoneNumber,
            amount,
            status: 'pending',
            transactionReference: clientReference,
          },
        });

        return { subscription, payment };
      });
    } catch (error) {
      if (error.message === 'DUPLICATE_SUBSCRIPTION') {
        throw new BadRequestException('Un abonnement actif existe déjà pour cet utilisateur.');
      }
      throw error;
    }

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
      default:
        throw new BadRequestException('Méthode de paiement non supportée');
    }

    return { ...result, paymentResult };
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

    if (payment.status === 'completed' && newStatus === 'completed') {
      return { received: true, status: 'already_completed' };
    }

    if (!payment.subscription) {
      throw new BadRequestException('Souscription non trouvée pour ce paiement');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: newStatus,
          transactionReference: transactionId,
        },
      });

      if (newStatus === 'completed') {
        const today = new Date();
        const previousEnd = new Date(payment.subscription.endDate);

        const duration = this.getPlanDuration(payment.subscription.plan);
        const newStartDate = today > previousEnd ? today : previousEnd;
        const newEndDate = this.addMonths(newStartDate, duration);

        await tx.subscription.update({
          where: { id: payment.subscription.id },
          data: {
            status: 'active',
            startDate: newStartDate,
            endDate: newEndDate,
          },
        });
      }
    });

    return { received: true, status: newStatus };
  }

  async updateSubscriptionStatus(
    subscriptionId: string,
    newStatus: 'active' | 'expired' | 'suspended' | 'cancelled',
  ) {
    return this.prisma.subscription.update({
      where: { id: subscriptionId },
      data: { status: newStatus },
    });
  }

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

  async suspendSubscription(companyId: string) {
    return this.prisma.subscription.updateMany({
      where: { companyId, status: 'active' },
      data: { status: 'suspended' },
    });
  }

  async reactivateSubscription(companyId: string) {
    return this.prisma.subscription.updateMany({
      where: {
        companyId,
        status: { in: ['suspended', 'expired'] },
        endDate: { gte: new Date() },
      },
      data: { status: 'active' },
    });
  }

  async getSubscriptionHistory(userId: string) {
    return this.prisma.subscription.findMany({
      where: { userId },
      orderBy: { startDate: 'desc' },
    });
  }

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

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async checkAndExpireSubscriptions() {
    const now = new Date();
    const activeSubs = await this.prisma.subscription.findMany({
      where: { status: 'active' },
      select: { id: true, endDate: true, gracePeriodDays: true },
    });

    const toExpireIds: string[] = [];
    for (const s of activeSubs) {
      const end = new Date(s.endDate);
      const graceEnd = new Date(end.getTime() + (s.gracePeriodDays || 0) * 24 * 60 * 60 * 1000);
      if (now > graceEnd) toExpireIds.push(s.id);
    }

    let expiredCount = 0;
    if (toExpireIds.length) {
      const res = await this.prisma.subscription.updateMany({
        where: { id: { in: toExpireIds } },
        data: { status: 'expired' },
      });
      expiredCount = res.count;
    }

    this.logger.log(`[CRON] ${expiredCount} abonnements expirés.`);
  }

  private addMonths(date: Date, months: number): Date {
    const d = new Date(date);
    const day = d.getDate();
    const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(day, lastDay));
    return target;
  }
}

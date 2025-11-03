import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../../prisma/prisma.service';
import { WaveService } from '../payment/wave.service';
import { Prisma, SubscriptionStatus, SubscriptionPlan, PaymentStatus, PaymentMethod } from '@prisma/client';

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
      orderBy: { endDate: 'desc' },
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
    plan: SubscriptionPlan,
    paymentMethod: PaymentMethod,
    phoneNumber: string,
  ) {
    // Vérifier l'utilisateur
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { Subscription: true },
    });

    if (!user) {
      throw new BadRequestException('Utilisateur non trouvé');
    }

    const now = new Date();

    // Vérifier les souscriptions existantes (actives ou en attente de paiement)
    const existingSubs = await this.prisma.subscription.findMany({
      where: {
        userId,
        status: { in: ['active', 'suspended'] },
      },
      include: {
        payments: {
          where: { status: 'pending' },
        },
      },
      orderBy: { endDate: 'desc' },
      take: 1,
    });

    if (existingSubs.length > 0) {
      const latestSub = existingSubs[0];
      
      // Vérifier si un paiement en attente existe déjà
      if (latestSub.payments.some(p => p.status === 'pending')) {
        throw new BadRequestException(
          'Un paiement est déjà en cours de traitement pour votre abonnement.'
        );
      }

      // Si la souscription est active ou suspendue et pas encore expirée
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
    const endDate = this.addMonths(startDate, this.getPlanDuration(plan));
    const clientReference = `sub_${Date.now()}_${userId}_${Math.random().toString(36).substr(2, 9)}`;

    try {
      // Utiliser une transaction pour créer la souscription et le paiement
      const result = await this.prisma.$transaction(async (tx) => {
        // Double vérification dans la transaction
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
            amount: new Prisma.Decimal(amount),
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
            amount: new Prisma.Decimal(amount),
            status: 'pending',
            transactionReference: clientReference,
          },
        });

        return { subscription, payment };
      });

      const { subscription, payment } = result;

      // Initier le paiement externe après la création réussie en DB
      let paymentResult;
      try {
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
      } catch (error) {
        // Log l'erreur et mettre à jour le statut du paiement
        this.logger.error(`Échec initiation paiement: ${error.message}`, error.stack);
        await this.prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'failed' },
        });
        throw new BadRequestException('Échec de l\'initiation du paiement. Veuillez réessayer.');
      }

      return { subscription, payment, paymentResult };

    } catch (error) {
      if (error.message === 'DUPLICATE_SUBSCRIPTION') {
        throw new BadRequestException('Un abonnement actif existe déjà pour cet utilisateur.');
      }
      this.logger.error(`Erreur création subscription: ${error.message}`, error.stack);
      throw error;
    }
  }

  async handleWaveCallback(body: any) {
    this.logger.debug('Réception callback Wave', body);
    const waveResult = body?.result?.[0];

    if (!waveResult) {
      throw new BadRequestException('Données Wave invalides');
    }

    const clientRef = waveResult.client_reference;
    const paymentStatus = waveResult.payment_status;
    const transactionId = waveResult.transaction_id;

    // Rechercher le paiement avec le clientRef ET vérifier qu'il est en pending
    const payment = await this.prisma.payment.findFirst({
      where: { 
        transactionReference: clientRef,
        status: 'pending',  // Important: ne traiter que les paiements en attente
      },
      include: { subscription: true },
    });

    if (!payment) {
      this.logger.warn(`Callback ignoré: paiement non trouvé ou déjà traité - ref ${clientRef}`);
      return { received: true, status: 'already_processed' };
    }

    const newStatus = paymentStatus === 'succeeded' ? 'completed' : 'failed';

    try {
      // Mise à jour atomique du paiement et de la souscription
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
            where: { id: payment.subscriptionId },
            data: {
              status: 'active',
              startDate: newStartDate,
              endDate: newEndDate,
            },
          });

          this.logger.log(`Subscription ${payment.subscriptionId} activée suite au paiement ${payment.id}`);
        } else {
          this.logger.warn(`Échec paiement ${payment.id} pour subscription ${payment.subscriptionId}`);
        }
      });

      return { received: true, status: newStatus };

    } catch (error) {
      this.logger.error(`Erreur traitement callback Wave: ${error.message}`, error.stack);
      throw error;
    }
  }

  async updateSubscriptionStatus(
    subscriptionId: string,
    newStatus: SubscriptionStatus,
  ) {
    return this.prisma.subscription.update({
      where: { id: subscriptionId },
      data: { status: newStatus },
    });
  }

  async suspendSubscription(companyId: string) {
    const result = await this.prisma.subscription.updateMany({
      where: { 
        companyId,
        status: 'active',
      },
      data: { status: 'suspended' },
    });

    this.logger.log(`${result.count} subscriptions suspendues pour company ${companyId}`);
    return result;
  }

  async reactivateSubscription(companyId: string) {
    // Ne réactiver que si pas de paiement en attente
    const result = await this.prisma.$transaction(async (tx) => {
      const subscriptions = await tx.subscription.findMany({
        where: {
          companyId,
          status: { in: ['suspended', 'expired'] },
        },
        include: {
          payments: {
            where: { status: 'pending' },
          },
        },
      });

      const toReactivate = subscriptions.filter(sub => 
        sub.payments.every(p => p.status !== 'pending')
      ).map(sub => sub.id);

      if (toReactivate.length === 0) {
        return { count: 0 };
      }

      return tx.subscription.updateMany({
        where: { id: { in: toReactivate } },
        data: { status: 'active' },
      });
    });

    this.logger.log(`${result.count} subscriptions réactivées pour company ${companyId}`);
    return result;
  }

  async getSubscriptionHistory(userId: string) {
    return this.prisma.subscription.findMany({
      where: { userId },
      include: {
        payments: {
          select: {
            status: true,
            amount: true,
            paymentMethod: true,
            createdAt: true,
          },
        },
      },
      orderBy: { startDate: 'desc' },
    });
  }

  async getSubscriptionStats(companyId: string) {
    const [total, active, expired, revenue] = await Promise.all([
      this.prisma.subscription.count({
        where: { companyId },
      }),
      this.prisma.subscription.count({
        where: { companyId, status: 'active' },
      }),
      this.prisma.subscription.count({
        where: { companyId, status: 'expired' },
      }),
      this.prisma.payment.aggregate({
        where: {
          subscription: { companyId },
          status: 'completed',
        },
        _sum: { amount: true },
      }),
    ]);

    return {
      total,
      active,
      expired,
      totalRevenue: revenue._sum.amount || new Prisma.Decimal(0),
    };
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async checkAndExpireSubscriptions() {
    const now = new Date();
    
    // Récupérer les abonnements actifs
    const activeSubs = await this.prisma.subscription.findMany({
      where: { status: 'active' },
      select: { id: true, endDate: true, gracePeriodDays: true },
    });

    // Filtrer ceux qui sont réellement expirés (après période de grâce)
    const toExpireIds = activeSubs
      .filter(sub => {
        const end = new Date(sub.endDate);
        const graceEnd = new Date(end.getTime() + (sub.gracePeriodDays || 0) * 24 * 60 * 60 * 1000);
        return now > graceEnd;
      })
      .map(sub => sub.id);

    if (toExpireIds.length > 0) {
      const result = await this.prisma.subscription.updateMany({
        where: { id: { in: toExpireIds } },
        data: { status: 'expired' },
      });

      this.logger.log(`[CRON] ${result.count} abonnements expirés`);
    }
  }

  private getPlanAmount(plan: SubscriptionPlan): number {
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

  private getPlanDuration(plan: SubscriptionPlan): number {
    switch (plan) {
      case 'monthly':
        return 1;
      case 'quarterly':
        return 3;
      case 'yearly':
        return 12;
      default:
        throw new Error('Type de plan non valide');
    }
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
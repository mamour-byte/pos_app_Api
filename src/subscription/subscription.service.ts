import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PaymentStatus, Prisma, Subscription } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { WaveService } from '../payment/wave.service';
import { randomUUID } from 'crypto';
import {
  getSubscriptionGracePeriodDays,
  getSubscriptionPeriodEnd,
  PurchasablePlan,
  SubscriptionPlanType,
  getSubscriptionPlanAmount,
} from './subscription-plan.config';

type SubscriptionStatus = 'active' | 'expired' | 'suspended' | 'cancelled';
type PaymentMethod = 'wave' | 'orange_money';
type AuthenticatedUser = {
  userId: string;
  companyId: string;
  role?: string;
};

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);
  private readonly pendingPaymentTimeoutMinutes = 15;
  private readonly CACHE_TTL_SECONDS = 60;
  private readonly CACHE_PREFIX = 'sub:status:';

  constructor(
    private readonly prisma: PrismaService,
    private readonly waveService: WaveService,
    private readonly redis: RedisService,
  ) {}

  async checkSubscriptionStatus(companyId: string) {
    const cacheKey = `${this.CACHE_PREFIX}${companyId}`;
    const cached = await this.redis.get<Record<string, unknown>>(cacheKey);
    if (cached) return cached;

    const result = await this._fetchSubscriptionStatus(companyId);
    await this.redis.set(cacheKey, result, this.CACHE_TTL_SECONDS);
    return result;
  }

  private async _fetchSubscriptionStatus(companyId: string) {
    const subscription = await this.findLatestCompanySubscription(companyId);
    if (!subscription) {
      return {
        isActive: false,
        reason: 'no_subscription',
        status: 'no_subscription',
      };
    }

    const now = new Date();
    const endDate = new Date(subscription.endDate);
    const gracePeriodEnd = this.getGracePeriodEnd(subscription);

    if (subscription.status === 'cancelled') {
      return {
        isActive: false,
        reason: 'cancelled',
        status: 'cancelled',
      };
    }

    if (now > gracePeriodEnd) {
      await this.updateSubscriptionStatus(
        subscription.id,
        'expired',
        subscription.companyId,
      );
      return {
        isActive: false,
        reason: 'expired',
        status: 'expired',
        endDate: subscription.endDate,
        daysLeft: 0,
      };
    }

    if (subscription.status === 'suspended') {
      return {
        isActive: false,
        reason: 'payment_pending',
        status: 'suspended',
        endDate: subscription.endDate,
      };
    }

    if (now > endDate) {
      return {
        isActive: true,
        inGracePeriod: true,
        status: subscription.status,
        daysLeft: Math.ceil(
          (gracePeriodEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
        ),
        endDate: subscription.endDate,
        gracePeriodEndDate: gracePeriodEnd,
        plan: subscription.plan,
      };
    }

    return {
      isActive: true,
      inGracePeriod: false,
      status: subscription.status,
      daysLeft: Math.ceil(
        (endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      ),
      endDate: subscription.endDate,
      startDate: subscription.startDate,
      plan: subscription.plan,
      amount: subscription.amount,
    };
  }

  async invalidateSubscriptionCache(companyId: string) {
    await this.redis.del(`${this.CACHE_PREFIX}${companyId}`);
  }

  async renewSubscription(
    user: AuthenticatedUser,
    plan: PurchasablePlan,
    paymentMethod: PaymentMethod,
    phoneNumber: string,
  ) {
    const account = await this.prisma.user.findFirst({
      where: {
        id: user.userId,
        companyId: user.companyId,
      },
      select: {
        id: true,
        companyId: true,
        name: true,
      },
    });

    if (!account) {
      throw new BadRequestException('Utilisateur non trouve');
    }

    const now = new Date();
    const timeoutThreshold = new Date(
      now.getTime() - this.pendingPaymentTimeoutMinutes * 60 * 1000,
    );

    await this.failStalePendingPayments(user.companyId, timeoutThreshold);

    const blockingPendingPayment = await this.prisma.payment.findFirst({
      where: {
        status: 'pending',
        createdAt: { gte: timeoutThreshold },
        subscription: {
          companyId: user.companyId,
        },
      },
      include: {
        subscription: {
          select: {
            id: true,
            plan: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (blockingPendingPayment) {
      const minutesElapsed = Math.floor(
        (now.getTime() - blockingPendingPayment.createdAt.getTime()) / 60000,
      );

      throw new BadRequestException({
        message:
          'Un paiement d abonnement est deja en cours de traitement pour cette entreprise.',
        paymentStatus: 'pending',
        initiatedAt: blockingPendingPayment.createdAt,
        minutesElapsed,
        retryAfter: Math.max(
          0,
          this.pendingPaymentTimeoutMinutes - minutesElapsed,
        ),
      });
    }

    const latestSubscription = await this.findLatestCompanySubscription(
      user.companyId,
    );

    if (latestSubscription) {
      this.assertRenewalAllowed(latestSubscription, now);
    }

    const amount = getSubscriptionPlanAmount(plan);
    const clientReference = this.buildClientReference(user.companyId);
    const endDate = getSubscriptionPeriodEnd(plan, now);

    const result = await this.prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.create({
        data: {
          userId: user.userId,
          companyId: user.companyId,
          plan: plan as any,
          amount,
          startDate: now,
          endDate,
          status: 'suspended',
          gracePeriodDays: getSubscriptionGracePeriodDays(plan),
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

    try {
      const paymentResult = await this.waveService.initiatePayment({
        phoneNumber,
        amount,
        description: `Souscription ${plan}`,
        clientReference,
      });

      return {
        subscription: result.subscription,
        payment: result.payment,
        paymentResult,
        message: 'Abonnement cree. Veuillez completer le paiement.',
        status: 'pending',
      };
    } catch (error) {
      await this.prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: result.payment.id },
          data: { status: 'failed' },
        });

        await tx.subscription.update({
          where: { id: result.subscription.id },
          data: { status: 'cancelled' },
        });
      });

      this.logger.error(
        `Payment initiation failed for subscription ${result.subscription.id}: ${error.message}`,
      );

      throw new BadRequestException({
        message: "Impossible d'initialiser le paiement. Veuillez reessayer.",
        paymentStatus: 'failed',
      });
    }
  }

  async handleWaveCallback(input: {
    body: any;
    rawBody?: Buffer;
    waveSignature?: string;
    authorization?: string;
  }) {
    this.waveService.verifyWebhookRequest({
      rawBody: input.rawBody,
      waveSignature: input.waveSignature,
      authorization: input.authorization,
    });

    const event = this.extractWaveEvent(input.body);
    if (!event.clientReference || !event.paymentStatus) {
      throw new BadRequestException('Donnees Wave invalides');
    }

    const payment = await this.prisma.payment.findFirst({
      where: {
        transactionReference: event.clientReference,
      },
      include: {
        subscription: true,
      },
    });

    if (!payment) {
      this.logger.warn(
        `Wave callback ignored - payment not found for reference ${event.clientReference}`,
      );
      return { received: true, status: 'payment_not_found' };
    }

    const targetStatus = this.normalizePaymentStatus(event.paymentStatus);
    if (!targetStatus) {
      this.logger.warn(
        `Wave callback ignored - unsupported status ${event.paymentStatus} for payment ${payment.id}`,
      );
      return { received: true, status: 'unsupported_status' };
    }

    if (payment.status === targetStatus) {
      return {
        received: true,
        status: 'already_processed',
        paymentId: payment.id,
      };
    }

    const outcome = await this.prisma.$transaction(async (tx) =>
      this.applyPaymentOutcome(tx, payment.id, targetStatus),
    );

    this.logger.log(
      `Wave callback processed for payment ${payment.id} with provider reference ${event.transactionId ?? 'n/a'}`,
    );

    return {
      received: true,
      status: outcome.payment.status,
      subscriptionId: outcome.subscription.id,
      paymentId: outcome.payment.id,
    };
  }

  async getLatestPaymentStatus(companyId: string) {
    const latestPayment = await this.prisma.payment.findFirst({
      where: {
        subscription: {
          companyId,
        },
      },
      include: {
        subscription: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!latestPayment) {
      return {
        hasPayment: false,
        message: 'Aucun paiement en cours',
      };
    }

    const now = new Date();
    const minutesElapsed = Math.floor(
      (now.getTime() - latestPayment.createdAt.getTime()) / 60000,
    );

    return {
      hasPayment: true,
      status: latestPayment.status,
      paymentId: latestPayment.id,
      subscriptionId: latestPayment.subscriptionId,
      createdAt: latestPayment.createdAt,
      minutesElapsed,
      canRetry:
        latestPayment.status === 'failed' ||
        (latestPayment.status === 'pending' &&
          minutesElapsed > this.pendingPaymentTimeoutMinutes),
    };
  }

  async updateSubscriptionStatus(
    subscriptionId: string,
    newStatus: SubscriptionStatus,
    companyId?: string,
  ) {
    const subscription = await this.prisma.subscription.findFirst({
      where: {
        id: subscriptionId,
        ...(companyId ? { companyId } : {}),
      },
    });

    if (!subscription) {
      throw new NotFoundException('Souscription introuvable');
    }

    return this.prisma.subscription.update({
      where: { id: subscription.id },
      data: { status: newStatus },
    });
  }

  async suspendSubscription(companyId: string) {
    return this.prisma.subscription.updateMany({
      where: { companyId, status: 'active' },
      data: { status: 'suspended' },
    });
  }

  async reactivateSubscription(companyId: string) {
    const now = new Date();
    return this.prisma.subscription.updateMany({
      where: {
        companyId,
        status: { in: ['suspended', 'expired'] },
        endDate: { gte: now },
      },
      data: { status: 'active' },
    });
  }

  async getSubscriptionHistory(companyId: string) {
    return this.prisma.subscription.findMany({
      where: { companyId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { startDate: 'desc' },
    });
  }

  async getSubscriptionStats(companyId: string) {
    const [total, active, expired, trial, completedPayments] =
      await Promise.all([
        this.prisma.subscription.count({ where: { companyId } }),
        this.prisma.subscription.count({
          where: { companyId, status: 'active' },
        }),
        this.prisma.subscription.count({
          where: { companyId, status: 'expired' },
        }),
        this.prisma.subscription.count({
          where: { companyId, plan: 'trial', status: 'active' },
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
      trial,
      totalRevenue: completedPayments._sum.amount || 0,
    };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async checkAndExpireSubscriptions(companyId?: string) {
    const now = new Date();
    const activeSubs = await this.prisma.subscription.findMany({
      where: {
        status: { in: ['active', 'suspended'] },
        ...(companyId ? { companyId } : {}),
      },
      select: {
        id: true,
        companyId: true,
        endDate: true,
        gracePeriodDays: true,
      },
    });

    const toExpireIds = activeSubs
      .filter((subscription) => now > this.getGracePeriodEnd(subscription))
      .map((subscription) => subscription.id);

    if (toExpireIds.length === 0) {
      return { count: 0 };
    }

    const result = await this.prisma.subscription.updateMany({
      where: { id: { in: toExpireIds } },
      data: { status: 'expired' },
    });

    this.logger.log(
      `[CRON - ${new Date().toISOString()}] ${result.count} abonnements expires.`,
    );

    return result;
  }

  private async findLatestCompanySubscription(companyId: string) {
    return this.prisma.subscription.findFirst({
      where: {
        companyId,
        status: { in: ['active', 'suspended', 'expired', 'cancelled'] },
      },
      orderBy: { startDate: 'desc' },
    });
  }

  private assertRenewalAllowed(subscription: Subscription, now: Date) {
    const endDate = new Date(subscription.endDate);
    const gracePeriodEnd = this.getGracePeriodEnd(subscription);

    if (subscription.status === 'active' && now < endDate) {
      throw new BadRequestException({
        message: 'Vous avez deja un abonnement actif en cours.',
        currentStatus: 'active',
        endDate: subscription.endDate,
        plan: subscription.plan,
      });
    }

    if (subscription.status === 'suspended' && now <= gracePeriodEnd) {
      throw new BadRequestException({
        message:
          'Un abonnement est deja en attente de paiement pour cette entreprise.',
        currentStatus: 'suspended',
        endDate: subscription.endDate,
      });
    }
  }

  private async failStalePendingPayments(companyId: string, timeout: Date) {
    const stalePayments = await this.prisma.payment.findMany({
      where: {
        status: 'pending',
        createdAt: { lt: timeout },
        subscription: {
          companyId,
        },
      },
      select: {
        id: true,
        subscriptionId: true,
      },
    });

    if (stalePayments.length === 0) {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      const paymentIds = stalePayments.map((payment) => payment.id);
      const subscriptionIds = stalePayments.map(
        (payment) => payment.subscriptionId,
      );

      await tx.payment.updateMany({
        where: { id: { in: paymentIds } },
        data: { status: 'failed' },
      });

      await tx.subscription.updateMany({
        where: {
          id: { in: subscriptionIds },
          status: 'suspended',
        },
        data: { status: 'cancelled' },
      });
    });
  }

  private async applyPaymentOutcome(
    tx: Prisma.TransactionClient,
    paymentId: string,
    targetStatus: Extract<PaymentStatus, 'completed' | 'failed' | 'cancelled'>,
  ) {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: {
        subscription: true,
      },
    });

    if (!payment) {
      throw new NotFoundException('Paiement introuvable');
    }

    if (payment.status === targetStatus) {
      return {
        payment,
        subscription: payment.subscription,
      };
    }

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: { status: targetStatus },
    });

    let subscriptionStatus: SubscriptionStatus = 'cancelled';
    let startDate = payment.subscription.startDate;
    let endDate = payment.subscription.endDate;

    if (targetStatus === 'completed') {
      const referenceDate = new Date();
      const previousEndDate = new Date(payment.subscription.endDate);
      const effectiveStartDate =
        previousEndDate > referenceDate ? previousEndDate : referenceDate;

      startDate = effectiveStartDate;
      endDate = getSubscriptionPeriodEnd(
        payment.subscription.plan as SubscriptionPlanType,
        effectiveStartDate,
      );
      subscriptionStatus = 'active';
    }

    const updatedSubscription = await tx.subscription.update({
      where: { id: payment.subscription.id },
      data: {
        status: subscriptionStatus,
        startDate,
        endDate,
      },
    });

    if (targetStatus === 'completed') {
      await this.invalidateSubscriptionCache(payment.subscription.companyId);
      await tx.subscription.updateMany({
        where: {
          companyId: payment.subscription.companyId,
          id: { not: payment.subscription.id },
          status: 'suspended',
        },
        data: { status: 'cancelled' },
      });

      await tx.subscription.updateMany({
        where: {
          companyId: payment.subscription.companyId,
          id: { not: payment.subscription.id },
          status: 'active',
          endDate: { lt: startDate },
        },
        data: { status: 'expired' },
      });
    }

    return {
      payment: updatedPayment,
      subscription: updatedSubscription,
    };
  }

  private getGracePeriodEnd(subscription: {
    endDate: Date;
    gracePeriodDays: number | null;
  }) {
    return new Date(
      new Date(subscription.endDate).getTime() +
        (subscription.gracePeriodDays || 0) * 24 * 60 * 60 * 1000,
    );
  }

  private buildClientReference(companyId: string) {
    return `sub_${Date.now()}_${companyId}_${randomUUID()}`;
  }

  private normalizePaymentStatus(
    status: string,
  ): Extract<PaymentStatus, 'completed' | 'failed' | 'cancelled'> | null {
    switch (status) {
      case 'succeeded':
      case 'completed':
      case 'success':
        return 'completed';
      case 'cancelled':
      case 'canceled':
        return 'cancelled';
      case 'failed':
      case 'expired':
      case 'error':
        return 'failed';
      default:
        return null;
    }
  }

  private extractWaveEvent(body: any) {
    const data = body?.data ?? body?.result?.[0] ?? body;

    const clientReference =
      data?.client_reference ??
      data?.checkout_session?.client_reference ??
      data?.session?.client_reference;

    const paymentStatus =
      data?.payment_status ??
      data?.status ??
      data?.when_completed?.payment_status ??
      (body?.type === 'checkout.session.completed'
        ? 'succeeded'
        : body?.type === 'checkout.session.payment_failed'
          ? 'failed'
          : body?.type === 'checkout.session.canceled'
            ? 'cancelled'
            : undefined);

    const transactionId =
      data?.transaction_id ??
      data?.id ??
      data?.checkout_session?.id ??
      data?.session?.id;

    return {
      clientReference,
      paymentStatus,
      transactionId,
    };
  }
}

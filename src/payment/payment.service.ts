import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizePagination } from '../common/pagination';
import { getSubscriptionPeriodEnd } from '../subscription/subscription-plan.config';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';
import { randomUUID } from 'crypto';

type AuthenticatedUser = {
  userId: string;
  companyId: string;
  role?: string;
};

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);
  private readonly pendingPaymentTimeoutMinutes = 15;

  constructor(private readonly prisma: PrismaService) {}

  async create(data: CreatePaymentDto, user: AuthenticatedUser) {
    const subscription = await this.prisma.subscription.findFirst({
      where: {
        id: data.subscriptionId,
        companyId: user.companyId,
      },
    });

    if (!subscription) {
      throw new NotFoundException('Souscription introuvable');
    }

    if (subscription.userId !== user.userId && user.role !== 'admin') {
      throw new ForbiddenException('Acces refuse a cette souscription');
    }

    if (subscription.plan === 'trial') {
      throw new BadRequestException(
        "Un abonnement d'essai ne genere pas de paiement manuel.",
      );
    }

    if (subscription.status === 'active') {
      throw new BadRequestException(
        'Impossible de creer un paiement pour un abonnement deja actif',
      );
    }

    const timeoutThreshold = new Date(
      Date.now() - this.pendingPaymentTimeoutMinutes * 60 * 1000,
    );

    const existingPendingPayment = await this.prisma.payment.findFirst({
      where: {
        subscriptionId: subscription.id,
        status: 'pending',
        createdAt: { gte: timeoutThreshold },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingPendingPayment) {
      throw new BadRequestException(
        'Un paiement est deja en cours pour cette souscription.',
      );
    }

    const payment = await this.prisma.payment.create({
      data: {
        subscriptionId: subscription.id,
        paymentMethod: data.paymentMethod,
        phoneNumber: data.phoneNumber,
        amount: subscription.amount,
        status: 'pending',
        transactionReference: this.buildTransactionReference(user.companyId),
      },
    });

    this.logger.log(`Payment ${payment.id} created successfully`);
    return payment;
  }

  async findOne(id: string, user: AuthenticatedUser) {
    const payment = await this.prisma.payment.findFirst({
      where: {
        id,
        subscription: {
          companyId: user.companyId,
        },
      },
      include: {
        subscription: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                name: true,
              },
            },
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException('Paiement introuvable');
    }

    if (payment.subscription.userId !== user.userId && user.role !== 'admin') {
      throw new ForbiddenException('Acces refuse a ce paiement');
    }

    return payment;
  }

  async findBySubscription(subscriptionId: string, user: AuthenticatedUser, page = 1, limit = 20) {
    const subscription = await this.prisma.subscription.findFirst({
      where: { id: subscriptionId, companyId: user.companyId },
    });
    if (!subscription) throw new NotFoundException('Souscription introuvable');
    if (subscription.userId !== user.userId && user.role !== 'admin')
      throw new ForbiddenException('Acces refuse a cette souscription');

    const pagination = normalizePagination({ page, limit, defaultLimit: 20, maxLimit: 100 });
    const [data, total] = await Promise.all([
      this.prisma.payment.findMany({
        where: { subscriptionId: subscription.id },
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.payment.count({ where: { subscriptionId: subscription.id } }),
    ]);
    return {
      data,
      meta: {
        total,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: Math.ceil(total / pagination.limit),
      },
    };
  }

  async findByUser(userId: string, page = 1, limit = 20) {
    const pagination = normalizePagination({ page, limit, defaultLimit: 20, maxLimit: 100 });
    const [data, total] = await Promise.all([
      this.prisma.payment.findMany({
        where: { subscription: { userId } },
        include: { subscription: true },
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.payment.count({ where: { subscription: { userId } } }),
    ]);
    return {
      data,
      meta: {
        total,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: Math.ceil(total / pagination.limit),
      },
    };
  }

  async update(id: string, data: UpdatePaymentDto, user: AuthenticatedUser) {
    this.assertAdmin(user);
    const payment = await this.findOne(id, user);

    return this.prisma.payment.update({
      where: { id: payment.id },
      data,
    });
  }

  async completePayment(
    id: string,
    user: AuthenticatedUser,
    transactionReference?: string,
  ) {
    this.assertAdmin(user);
    await this.findOne(id, user);

    return this.prisma.$transaction(async (tx) =>
      this.applyPaymentOutcome(tx, id, 'completed', transactionReference),
    );
  }

  async failPayment(id: string, user: AuthenticatedUser) {
    this.assertAdmin(user);
    await this.findOne(id, user);

    return this.prisma.$transaction(async (tx) =>
      this.applyPaymentOutcome(tx, id, 'failed'),
    );
  }

  async getCompanyPaymentStats(companyId: string) {
    const stats = await this.prisma.payment.aggregate({
      where: {
        subscription: {
          companyId,
        },
      },
      _sum: {
        amount: true,
      },
      _count: {
        status: true,
      },
    });

    const byStatus = await this.prisma.payment.groupBy({
      by: ['status'],
      where: {
        subscription: {
          companyId,
        },
      },
      _count: true,
      _sum: {
        amount: true,
      },
    });

    return {
      totalAmount: stats._sum.amount || 0,
      totalCount: stats._count.status || 0,
      byStatus: byStatus.map((item) => ({
        status: item.status,
        count: item._count,
        totalAmount: item._sum.amount || 0,
      })),
    };
  }

  private async applyPaymentOutcome(
    tx: Prisma.TransactionClient,
    paymentId: string,
    targetStatus: Extract<PaymentStatus, 'completed' | 'failed' | 'cancelled'>,
    transactionReference?: string,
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
      return payment;
    }

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: targetStatus,
        transactionReference:
          transactionReference ?? payment.transactionReference,
      },
    });

    if (targetStatus === 'completed') {
      const baseDate =
        payment.subscription.endDate > new Date()
          ? payment.subscription.endDate
          : new Date();

      await tx.subscription.update({
        where: { id: payment.subscriptionId },
        data: {
          status: 'active',
          startDate: baseDate,
          endDate: getSubscriptionPeriodEnd(
            payment.subscription.plan as any,
            baseDate,
          ),
        },
      });

      await tx.subscription.updateMany({
        where: {
          companyId: payment.subscription.companyId,
          id: { not: payment.subscriptionId },
          status: 'suspended',
        },
        data: { status: 'cancelled' },
      });
    } else {
      await tx.subscription.update({
        where: { id: payment.subscriptionId },
        data: {
          status: targetStatus === 'cancelled' ? 'cancelled' : 'cancelled',
        },
      });
    }

    return updatedPayment;
  }

  private buildTransactionReference(companyId: string) {
    return `pay_${Date.now()}_${companyId}_${randomUUID()}`;
  }

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== 'admin') {
      throw new ForbiddenException('Acces reserve aux administrateurs');
    }
  }
}

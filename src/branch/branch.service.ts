import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizePagination } from '../common/pagination';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { getSubscriptionPlanLimits } from '../subscription/subscription-plan.config';

@Injectable()
export class BranchService {
  constructor(private readonly prisma: PrismaService) {}

  async create(companyId: string, data: CreateBranchDto) {
    await this.assertBranchLimitNotReached(companyId);

    const branch = await this.prisma.branch.create({
      data: { ...data, companyId },
    });

    // Initialiser le ProductStock à 0 pour tous les produits existants de l'entreprise dans cette nouvelle boutique
    const products = await this.prisma.product.findMany({
      where: { companyId },
    });

    if (products.length > 0) {
      await this.prisma.productStock.createMany({
        data: products.map((product) => ({
          productId: product.id,
          branchId: branch.id,
          stock: 0,
        })),
        skipDuplicates: true,
      });
    }

    return branch;
  }

  async findAll(companyId: string, page = 1, limit = 50) {
    const pagination = normalizePagination({ page, limit, defaultLimit: 50, maxLimit: 100 });
    const [data, total] = await Promise.all([
      this.prisma.branch.findMany({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.branch.count({ where: { companyId } }),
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

  async findOne(id: string, companyId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id, companyId },
    });

    if (!branch) {
      throw new NotFoundException('Boutique non trouvée');
    }

    return branch;
  }

  async update(id: string, companyId: string, data: UpdateBranchDto) {
    const branch = await this.findOne(id, companyId);
    return this.prisma.branch.update({ where: { id: branch.id }, data });
  }

  private async assertBranchLimitNotReached(companyId: string) {
    const subscription = await this.prisma.subscription.findFirst({
      where: { companyId, status: 'active' },
      orderBy: { startDate: 'desc' },
    });

    if (!subscription) {
      throw new ForbiddenException('Aucun abonnement actif. Veuillez renouveler votre abonnement.');
    }

    const limits = getSubscriptionPlanLimits(subscription.plan as any);

    if (!limits.multiBranch) {
      throw new ForbiddenException(
        `Votre abonnement "${subscription.plan}" ne permet pas de gérer plusieurs boutiques. ` +
        `Passez au plan Business pour activer cette fonctionnalité.`,
      );
    }

    const currentCount = await this.prisma.branch.count({ where: { companyId } });

    if (currentCount >= limits.maxBranches) {
      throw new ForbiddenException(
        `Votre abonnement est limité à ${limits.maxBranches} boutique(s). ` +
        `Passez à un plan supérieur pour en ajouter davantage.`,
      );
    }
  }
}

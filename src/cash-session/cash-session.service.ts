import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { normalizePagination } from '../common/pagination';
import { OpenSessionDto } from './dto/open-session.dto';
import { CloseSessionDto } from './dto/close-session.dto';
import { CreateCashTransactionDto } from './dto/create-transaction.dto';

@Injectable()
export class CashSessionService {
  // Session active d'un caissier — TTL 16h (durée max d'une journée de travail)
  private readonly SESSION_TTL = 16 * 60 * 60;
  private readonly SESSION_PREFIX = 'cash:session:';

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private sessionKey(userId: string) {
    return `${this.SESSION_PREFIX}${userId}`;
  }

  async open(userId: string, companyId: string, userBranchId: string | null, data: OpenSessionDto) {
    // Vérifier d'abord dans Redis
    const cached = await this.redis.get<{ id: string }>(this.sessionKey(userId));
    if (cached) {
      throw new BadRequestException('Vous avez déjà une session de caisse ouverte.');
    }

    // Double-check DB (sécurité si Redis était down)
    const activeSession = await this.prisma.cashSession.findFirst({
      where: { cashierId: userId, status: 'OPEN' },
    });
    if (activeSession) {
      // Resynchroniser Redis si la session existe en DB mais pas en cache
      await this.redis.set(this.sessionKey(userId), activeSession, this.SESSION_TTL);
      throw new BadRequestException('Vous avez déjà une session de caisse ouverte.');
    }

    const branchId = data.branchId || userBranchId;
    if (!branchId) {
      throw new BadRequestException('Veuillez spécifier la boutique (branchId) pour ouvrir la caisse.');
    }

    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, companyId } });
    if (!branch) throw new BadRequestException('Boutique invalide.');

    const session = await this.prisma.cashSession.create({
      data: { cashierId: userId, branchId, openingBalance: data.openingBalance, status: 'OPEN' },
    });

    // Stocker la session dans Redis
    await this.redis.set(this.sessionKey(userId), session, this.SESSION_TTL);

    return session;
  }

  async close(userId: string, data: CloseSessionDto) {
    // Récupérer depuis Redis ou DB
    const cachedSession = await this.redis.get<{ id: string; openingBalance: number }>(
      this.sessionKey(userId),
    );

    const session = cachedSession
      ? await this.prisma.cashSession.findUnique({ where: { id: cachedSession.id } })
      : await this.prisma.cashSession.findFirst({ where: { cashierId: userId, status: 'OPEN' } });

    if (!session) throw new NotFoundException('Aucune session de caisse ouverte trouvée.');

    const [sales, transactions] = await Promise.all([
      this.prisma.sale.findMany({
        where: { sessionId: session.id, paymentMethod: 'CASH', creditNote: { is: null } },
      }),
      this.prisma.cashTransaction.findMany({ where: { sessionId: session.id } }),
    ]);

    const totalCashSales = sales.reduce((sum, s) => sum + s.total, 0);
    const totalIn = transactions.filter((t) => t.type === 'IN').reduce((sum, t) => sum + t.amount, 0);
    const totalOut = transactions.filter((t) => t.type === 'OUT').reduce((sum, t) => sum + t.amount, 0);
    const expectedBalance = session.openingBalance + totalCashSales + totalIn - totalOut;

    const closed = await this.prisma.cashSession.update({
      where: { id: session.id },
      data: { status: 'CLOSED', closingBalance: data.closingBalance, expectedBalance, closedAt: new Date() },
      include: { transactions: true },
    });

    // Supprimer la session du cache
    await this.redis.del(this.sessionKey(userId));

    return closed;
  }

  async addTransaction(userId: string, data: CreateCashTransactionDto) {
    // Récupérer l'ID de session depuis Redis
    const cached = await this.redis.get<{ id: string }>(this.sessionKey(userId));
    const sessionId = cached?.id;

    if (!sessionId) {
      // Fallback DB
      const session = await this.prisma.cashSession.findFirst({
        where: { cashierId: userId, status: 'OPEN' },
      });
      if (!session) {
        throw new BadRequestException(
          "Vous devez avoir une session de caisse ouverte pour enregistrer un mouvement d'espèces.",
        );
      }
      return this.prisma.cashTransaction.create({
        data: { sessionId: session.id, amount: data.amount, type: data.type, reason: data.reason },
      });
    }

    return this.prisma.cashTransaction.create({
      data: { sessionId, amount: data.amount, type: data.type, reason: data.reason },
    });
  }

  async getCurrentSession(userId: string) {
    // Essayer Redis d'abord pour l'ID, puis charger les détails depuis DB
    const cached = await this.redis.get<{ id: string }>(this.sessionKey(userId));

    if (!cached) {
      // Fallback DB + resync Redis si trouvé
      const session = await this.prisma.cashSession.findFirst({
        where: { cashierId: userId, status: 'OPEN' },
        include: {
          transactions: { orderBy: { createdAt: 'desc' } },
          sales: { where: { creditNote: { is: null } }, orderBy: { createdAt: 'desc' } },
        },
      });

      if (!session) return { active: false, session: null };

      await this.redis.set(this.sessionKey(userId), { id: session.id }, this.SESSION_TTL);
      return { active: true, session };
    }

    // Charger les détails complets depuis DB avec l'ID du cache
    const session = await this.prisma.cashSession.findUnique({
      where: { id: cached.id },
      include: {
        transactions: { orderBy: { createdAt: 'desc' } },
        sales: { where: { creditNote: { is: null } }, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!session || session.status !== 'OPEN') {
      await this.redis.del(this.sessionKey(userId));
      return { active: false, session: null };
    }

    return { active: true, session };
  }

  async getHistoricalSessions(companyId: string, page = 1, limit = 20) {
    const pagination = normalizePagination({ page, limit, defaultLimit: 20, maxLimit: 100 });
    const [data, total] = await Promise.all([
      this.prisma.cashSession.findMany({
        where: { branch: { companyId } },
        include: {
          cashier: { select: { id: true, name: true, email: true } },
          branch: { select: { id: true, name: true } },
        },
        orderBy: { openedAt: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.cashSession.count({ where: { branch: { companyId } } }),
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
}

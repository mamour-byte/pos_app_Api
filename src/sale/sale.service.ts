import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { normalizePagination } from '../common/pagination';
import { CreateSaleDto } from './dto/create-sale.dto';
import { SyncSalesDto } from './dto/sync-sales.dto';
import {
  endOfDay,
  endOfMonth,
  endOfWeek,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

@Injectable()
export class SaleService {
  private readonly logger = new Logger(SaleService.name);
  private readonly SESSION_PREFIX = 'cash:session:';

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async create(
    companyId: string,
    cashierId: string,
    cashierRole: string,
    cashierBranchId: string | null,
    data: CreateSaleDto,
  ) {
    if (!data.products || data.products.length === 0) {
      throw new BadRequestException('Aucun produit fourni pour la vente.');
    }

    const branchId = data.branchId || cashierBranchId;
    if (!branchId) {
      throw new BadRequestException('Boutique (branchId) manquante.');
    }

    await this.assertBranchBelongsToCompany(branchId, companyId);

    // 1. Gérer la session de caisse via Redis d'abord
    const cachedSession = await this.redis.get<{ id: string }>(
      `${this.SESSION_PREFIX}${cashierId}`,
    );

    let activeSession: { id: string } | null = cachedSession;

    if (!activeSession) {
      // Fallback DB si Redis miss
      activeSession = await this.prisma.cashSession.findFirst({
        where: { cashierId, status: 'OPEN' },
        select: { id: true },
      });
    }

    if (cashierRole === 'cashier' && !activeSession) {
      throw new BadRequestException(
        'Vous devez ouvrir une session de caisse avant de pouvoir enregistrer une vente.',
      );
    }

    const normalizedItems = this.normalizeSaleItems(data);
    const productIds = normalizedItems.map((item) => item.productId);

    // Charger les produits et valider
    const products = await this.prisma.product.findMany({
      where: {
        id: { in: productIds },
        companyId,
        isActive: true,
      },
      select: { id: true, name: true, price: true, trackStock: true },
    });

    if (products.length !== productIds.length) {
      const foundIds = new Set(products.map((product) => product.id));
      const missingIds = productIds.filter((id) => !foundIds.has(id));
      throw new BadRequestException(
        `Produits invalides ou inactifs: ${missingIds.join(', ')}`,
      );
    }

    const productMap = new Map(products.map((product) => [product.id, product]));
    const trackedProductIds = products.filter((p) => p.trackStock).map((p) => p.id);
    const stockRows = await this.prisma.productStock.findMany({
      where: {
        branchId,
        productId: { in: trackedProductIds },
      },
    });
    const stockMap = new Map(stockRows.map((row) => [row.productId, row.stock]));

    // Vérifier les stocks dans la boutique cible
    const saleLines: { productId: string; quantity: number; price: number }[] = [];
    for (const item of normalizedItems) {
      const product = productMap.get(item.productId);
      if (!product) {
        throw new BadRequestException(`Produit introuvable: ${item.productId}`);
      }

      if (product.trackStock) {
        const currentStockQty = stockMap.get(item.productId) ?? 0;
        if (currentStockQty === 0) {
          throw new BadRequestException(
            JSON.stringify({ code: 'OUT_OF_STOCK', productId: item.productId, productName: product.name }),
          );
        }
        if (currentStockQty < item.quantity) {
          throw new BadRequestException(
            JSON.stringify({ code: 'INSUFFICIENT_STOCK', productId: item.productId, productName: product.name, available: currentStockQty, requested: item.quantity }),
          );
        }
      }

      saleLines.push({
        productId: item.productId,
        quantity: item.quantity,
        price: product.price,
      });
    }

    const total = saleLines.reduce((sum, item) => sum + item.price * item.quantity, 0);

    // Valider l'avoir si utilisé comme moyen de paiement
    if (data.creditNoteId) {
      if (data.paymentMethod !== 'CREDIT_NOTE') {
        throw new BadRequestException('paymentMethod doit être CREDIT_NOTE quand un creditNoteId est fourni.');
      }
      const creditNote = await this.prisma.creditNote.findFirst({
        where: { id: data.creditNoteId, companyId, status: 'OPEN' },
      });
      if (!creditNote) {
        throw new BadRequestException('Avoir introuvable, déjà utilisé ou annulé.');
      }
      if (creditNote.remainingAmount < total) {
        throw new BadRequestException(
          `Solde de l'avoir insuffisant. Disponible: ${creditNote.remainingAmount}, requis: ${total}.`,
        );
      }
    }

    // Effectuer la transaction Prisma pour la vente et le stock
    const sale = await this.prisma.$transaction(async (tx) => {
      // Décrémenter les stocks et enregistrer les mouvements
      for (const line of saleLines) {
        const product = productMap.get(line.productId);
        if (!product?.trackStock) continue;

        const updateResult = await tx.productStock.updateMany({
          where: {
            productId: line.productId,
            branchId,
            stock: { gte: line.quantity },
          },
          data: {
            stock: {
              decrement: line.quantity,
            },
          },
        });

        if (updateResult.count !== 1) {
          const p = productMap.get(line.productId);
          throw new BadRequestException(
            JSON.stringify({ code: 'INSUFFICIENT_STOCK', productId: line.productId, productName: p?.name ?? line.productId }),
          );
        }
      }

      // Créer la vente
      const createdSale = await tx.sale.create({
        data: {
          companyId,
          branchId,
          cashierId,
          sessionId: activeSession?.id || null,
          total,
          paymentMethod: data.paymentMethod || 'CASH',
          paymentReference: data.paymentReference || null,
          offlineId: data.offlineId || null,
          ...(data.creditNoteId ? { creditNoteId: data.creditNoteId } : {}),
          products: {
            create: saleLines,
          },
        },
        include: {
          products: {
            include: {
              product: {
                select: { id: true, name: true, price: true },
              },
            },
          },
        },
      });

      // Mettre à jour l'avoir si utilisé
      if (data.creditNoteId) {
        const creditNote = await tx.creditNote.findUnique({
          where: { id: data.creditNoteId },
          select: { remainingAmount: true },
        });
        const newRemaining = (creditNote?.remainingAmount ?? 0) - total;
        await tx.creditNote.update({
          where: { id: data.creditNoteId },
          data: {
            remainingAmount: newRemaining,
            status: newRemaining <= 0 ? 'USED' : 'OPEN',
          },
        });
      }

      // Créer les mouvements de stock d'audit liés à la vente
      const trackedLines = saleLines.filter((l) => productMap.get(l.productId)?.trackStock);
      if (trackedLines.length > 0) {
        await tx.stockMovement.createMany({
          data: trackedLines.map((line) => ({
            productId: line.productId,
            branchId,
            quantity: -line.quantity,
            type: 'SALE',
            description: `Vente #${createdSale.id}`,
            saleId: createdSale.id,
          })),
        });
      }

      return createdSale;
    });

    this.logger.log(`Sale ${sale.id} created online at branch ${branchId}`);
    return sale;
  }

  async syncSales(companyId: string, cashierId: string, cashierBranchId: string | null, data: SyncSalesDto) {
    const results: {
      syncedCount: number;
      skippedCount: number;
      errors: { offlineId: string; error: string }[];
    } = {
      syncedCount: 0,
      skippedCount: 0,
      errors: [],
    };

    const BATCH_SIZE = 10;
    for (let i = 0; i < data.sales.length; i += BATCH_SIZE) {
      const batch = data.sales.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(
        batch.map((saleData) => this.processSingleSync(companyId, cashierId, cashierBranchId, saleData, results)),
      );
    }

    return results;
  }

  private async processSingleSync(
    companyId: string,
    cashierId: string,
    cashierBranchId: string | null,
    saleData: CreateSaleDto,
    results: { syncedCount: number; skippedCount: number; errors: { offlineId: string; error: string }[] },
  ) {
    const offlineId = saleData.offlineId;
    try {
      if (!offlineId) throw new BadRequestException('offlineId est obligatoire pour la synchronisation');

      const existingSale = await this.prisma.sale.findUnique({ where: { offlineId } });
      if (existingSale) { results.skippedCount++; return; }

      const branchId = saleData.branchId || cashierBranchId;
      if (!branchId) throw new BadRequestException('branchId manquant pour la vente hors-ligne.');
      await this.assertBranchBelongsToCompany(branchId, companyId);

      const normalizedItems = this.normalizeSaleItems(saleData);
      const productIds = normalizedItems.map((item) => item.productId);

      const products = await this.prisma.product.findMany({
        where: { id: { in: productIds }, companyId, isActive: true },
      });

      if (products.length !== productIds.length)
        throw new BadRequestException('Certains produits de la vente hors-ligne sont invalides ou inactifs.');

      const productMap = new Map(products.map((p) => [p.id, p]));
      const saleLines = normalizedItems.map((item) => {
        const product = productMap.get(item.productId);
        if (!product) throw new BadRequestException(`Produit introuvable : ${item.productId}`);
        return { productId: item.productId, quantity: item.quantity, price: product.price };
      });

      const total = saleData.total ?? saleLines.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const transactionDate = saleData.createdAt ? new Date(saleData.createdAt) : new Date();

      await this.prisma.$transaction(async (tx) => {
        for (const line of saleLines) {
          const existing = await tx.productStock.findUnique({
            where: { productId_branchId: { productId: line.productId, branchId } },
          });
          const currentStock = existing?.stock ?? 0;
          const newStock = Math.max(0, currentStock - line.quantity);
          await tx.productStock.upsert({
            where: { productId_branchId: { productId: line.productId, branchId } },
            create: { productId: line.productId, branchId, stock: 0 },
            update: { stock: newStock },
          });
        }

        const createdSale = await tx.sale.create({
          data: {
            companyId, branchId, cashierId, total,
            sessionId: saleData.sessionId ?? null,
            paymentMethod: saleData.paymentMethod || 'CASH',
            paymentReference: saleData.paymentReference || null,
            offlineId,
            createdAt: transactionDate,
            products: { create: saleLines },
          },
        });

        await tx.stockMovement.createMany({
          data: saleLines.map((line) => ({
            productId: line.productId, branchId,
            quantity: -line.quantity, type: 'SALE',
            description: `Vente Synchronisée Hors-ligne #${createdSale.id}`,
            saleId: createdSale.id, createdAt: transactionDate,
          })),
        });
      });

      results.syncedCount++;
    } catch (err) {
      this.logger.error(`Erreur de synchronisation pour la vente ${offlineId || 'inconnue'}: ${err.message}`);
      results.errors.push({ offlineId: offlineId || 'inconnue', error: err.message });
    }
  }

  // Ancienne boucle séquentielle remplacée — méthode conservée pour compatibilité
  private async _syncSalesLegacy(companyId: string, cashierId: string, cashierBranchId: string | null, data: SyncSalesDto) {
    const results = { syncedCount: 0, skippedCount: 0, errors: [] as { offlineId: string; error: string }[] };
    for (const saleData of data.sales) {
      const offlineId = saleData.offlineId;
      try {
        if (!offlineId) {
          throw new BadRequestException('offlineId est obligatoire pour la synchronisation');
        }

        // 1. Idempotence : Vérifier si la vente existe déjà
        const existingSale = await this.prisma.sale.findUnique({
          where: { offlineId },
        });

        if (existingSale) {
          results.skippedCount++;
          continue;
        }

        const branchId = saleData.branchId || cashierBranchId;
        if (!branchId) {
          throw new BadRequestException('branchId manquant pour la vente hors-ligne.');
        }

        const normalizedItems = this.normalizeSaleItems(saleData);
        const productIds = normalizedItems.map((item) => item.productId);

        const products = await this.prisma.product.findMany({
          where: {
            id: { in: productIds },
            companyId,
            isActive: true,
          },
        });

        if (products.length !== productIds.length) {
          throw new BadRequestException('Certains produits de la vente hors-ligne sont invalides ou inactifs.');
        }

        const productMap = new Map(products.map((p) => [p.id, p]));

        const saleLines = normalizedItems.map((item) => {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new BadRequestException(`Produit introuvable : ${item.productId}`);
          }
          return {
            productId: item.productId,
            quantity: item.quantity,
            price: product.price,
          };
        });

        const total = saleLines.reduce((sum, item) => sum + item.price * item.quantity, 0);

        // Date de transaction originale
        const transactionDate = saleData.createdAt ? new Date(saleData.createdAt) : new Date();

        // Insérer la vente et décrémenter le stock (même si cela devient négatif, car la transaction physique a déjà eu lieu)
        await this.prisma.$transaction(async (tx) => {
          for (const line of saleLines) {
            await tx.productStock.upsert({
              where: {
                productId_branchId: {
                  productId: line.productId,
                  branchId,
                },
              },
              create: {
                productId: line.productId,
                branchId,
                stock: -line.quantity,
              },
              update: {
                stock: {
                  decrement: line.quantity,
                },
              },
            });
          }

          const createdSale = await tx.sale.create({
            data: {
              companyId,
              branchId,
              cashierId,
              total,
              paymentMethod: saleData.paymentMethod || 'CASH',
              paymentReference: saleData.paymentReference || null,
              offlineId,
              createdAt: transactionDate,
              products: {
                create: saleLines,
              },
            },
          });

          await tx.stockMovement.createMany({
            data: saleLines.map((line) => ({
              productId: line.productId,
              branchId,
              quantity: -line.quantity,
              type: 'SALE',
              description: `Vente Synchronisée Hors-ligne #${createdSale.id}`,
              saleId: createdSale.id,
              createdAt: transactionDate,
            })),
          });
        });

        results.syncedCount++;
      } catch (err) {
        this.logger.error(`Erreur de synchronisation pour la vente ${offlineId || 'inconnue'}: ${err.message}`);
        results.errors.push({ offlineId: offlineId || 'inconnue', error: err.message });
      }
    }
    return results;
  }

  async findAll(
    companyId: string,
    branchId?: string,
    page = 1,
    limit = 20,
  ) {
    const pagination = normalizePagination({ page, limit, defaultLimit: 20, maxLimit: 100 });
    const whereClause: any = { companyId, creditNote: { is: null } };
    if (branchId) whereClause.branchId = branchId;

    const [data, total] = await Promise.all([
      this.prisma.sale.findMany({
        where: whereClause,
        include: {
          branch: { select: { name: true } },
          cashier: { select: { name: true, email: true } },
          products: { include: { product: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.sale.count({ where: whereClause }),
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
    return this.prisma.sale.findFirst({
      where: { id, companyId },
      include: {
        branch: { select: { name: true } },
        cashier: { select: { name: true } },
        products: { include: { product: true } },
        creditNote: {
          select: { id: true, number: true, status: true, totalAmount: true, createdAt: true },
        },
      },
    });
  }

  async getTodayTotal(companyId: string, branchId?: string): Promise<{
    date: Date;
    total: number;
    count: number;
  }> {
    const timeZone = 'Africa/Dakar';
    const now = new Date();
    const zonedDate = toZonedTime(now, timeZone);

    const start = startOfDay(zonedDate);
    const end = endOfDay(zonedDate);

    const whereClause: any = {
      companyId,
      creditNote: { is: null },
      createdAt: {
        gte: start,
        lte: end,
      },
    };

    if (branchId) {
      whereClause.branchId = branchId;
    }

    const { _sum, _count } = await this.prisma.sale.aggregate({
      where: whereClause,
      _sum: { total: true },
      _count: true,
    });

    return {
      date: zonedDate,
      total: _sum.total ?? 0,
      count: _count,
    };
  }

  async getMonthlyTotal(companyId: string, branchId?: string): Promise<{
    month: Date;
    total: number;
    count: number;
  }> {
    const timeZone = 'Africa/Dakar';
    const now = new Date();
    const zonedDate = toZonedTime(now, timeZone);

    const start = startOfMonth(zonedDate);
    const end = endOfMonth(zonedDate);

    const whereClause: any = {
      companyId,
      creditNote: { is: null },
      createdAt: {
        gte: start,
        lte: end,
      },
    };

    if (branchId) {
      whereClause.branchId = branchId;
    }

    const { _sum, _count } = await this.prisma.sale.aggregate({
      where: whereClause,
      _sum: { total: true },
      _count: true,
    });

    return {
      month: zonedDate,
      total: _sum.total ?? 0,
      count: _count,
    };
  }

  async getSalesByDayThisWeek(companyId: string, branchId?: string) {
    const timeZone = 'Africa/Dakar';
    const now = new Date();
    const zonedNow = toZonedTime(now, timeZone);

    const start = toZonedTime(
      startOfWeek(zonedNow, { weekStartsOn: 1 }),
      timeZone,
    );
    const end = toZonedTime(endOfWeek(zonedNow, { weekStartsOn: 1 }), timeZone);

    const whereClause: any = {
      companyId,
      creditNote: { is: null },
      createdAt: {
        gte: start,
        lte: end,
      },
    };

    if (branchId) {
      whereClause.branchId = branchId;
    }

    const sales = await this.prisma.sale.findMany({
      where: whereClause,
    });

    const salesByDay = Array(7).fill(0);

    for (const sale of sales) {
      const localDate = toZonedTime(sale.createdAt, timeZone);
      const day = localDate.getDay();
      const index = day === 0 ? 6 : day - 1;
      salesByDay[index] += sale.total;
    }

    return {
      week: { start, end },
      days: salesByDay,
    };
  }

  async getMonthlyRevenueSummary(companyId: string, branchId?: string) {
    const now = new Date();
    const year = now.getFullYear();

    const branchFilter = branchId ? Prisma.sql`AND s."branchId" = ${branchId}` : Prisma.empty;

    const rows = await this.prisma.$queryRaw<{ month: number; total: number }[]>(
      Prisma.sql`
        SELECT
          EXTRACT(MONTH FROM s."createdAt")::int - 1 AS month,
          COALESCE(SUM(s.total), 0)::float            AS total
        FROM "Sale" s
        WHERE s."companyId" = ${companyId}
          AND EXTRACT(YEAR FROM s."createdAt") = ${year}
          AND NOT EXISTS (SELECT 1 FROM "CreditNote" cn WHERE cn."originalSaleId" = s.id)
          ${branchFilter}
        GROUP BY EXTRACT(MONTH FROM s."createdAt")
        ORDER BY month
      `,
    );

    const monthly = Array(12).fill(0);
    rows.forEach((row) => {
      monthly[row.month] = Number(row.total);
    });

    return { revenues: monthly };
  }

  private normalizeSaleItems(data: CreateSaleDto) {
    const mergedItems = new Map<string, number>();

    for (const item of data.products) {
      const currentQuantity = mergedItems.get(item.productId) ?? 0;
      mergedItems.set(item.productId, currentQuantity + item.quantity);
    }

    return Array.from(mergedItems.entries()).map(([productId, quantity]) => ({
      productId,
      quantity,
    }));
  }

  private async assertBranchBelongsToCompany(branchId: string, companyId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, companyId },
      select: { id: true },
    });

    if (!branch) {
      throw new BadRequestException("La boutique specifiee est invalide ou n'appartient pas a votre entreprise.");
    }
  }
}

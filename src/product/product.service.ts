import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { AdjustStockDto } from './dto/adjust-stock.dto';

@Injectable()
export class ProductService {
  private readonly CACHE_TTL = 300; // 5 minutes
  private readonly CACHE_PREFIX = 'products:';

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private cacheKey(companyId: string, categoryId?: string) {
    return `${this.CACHE_PREFIX}${companyId}:${categoryId ?? 'all'}`;
  }

  private async invalidate(companyId: string) {
    await this.redis.delPattern(`${this.CACHE_PREFIX}${companyId}:*`);
  }

  async create(companyId: string, creatorBranchId: string | null, data: CreateProductDto) {
    const { stock, branchId, ...productData } = data;

    if (branchId) {
      const targetBranch = await this.prisma.branch.findFirst({
        where: { id: branchId, companyId },
        select: { id: true },
      });

      if (!targetBranch) {
        throw new BadRequestException("La boutique specifiee est invalide ou n'appartient pas a votre entreprise.");
      }
    }

    const product = await this.prisma.product.create({
      data: { ...productData, companyId },
    });

    const branches = await this.prisma.branch.findMany({ where: { companyId } });

    if (branches.length > 0) {
      await this.prisma.productStock.createMany({
        data: branches.map((b) => ({ productId: product.id, branchId: b.id, stock: 0 })),
      });

      const targetBranchId = branchId || creatorBranchId || branches[0].id;
      if (!branches.some((branch) => branch.id === targetBranchId)) {
        throw new BadRequestException("La boutique specifiee est invalide ou n'appartient pas a votre entreprise.");
      }
      const initialStockQty = stock ?? 0;

      if (initialStockQty > 0) {
        await this.prisma.productStock.update({
          where: { productId_branchId: { productId: product.id, branchId: targetBranchId } },
          data: { stock: initialStockQty },
        });

        await this.prisma.stockMovement.create({
          data: {
            productId: product.id,
            branchId: targetBranchId,
            quantity: initialStockQty,
            type: 'RESTOCK',
            description: 'Stock initial lors de la création du produit',
          },
        });
      }
    }

    await this.invalidate(companyId);

    return this.prisma.product.findUnique({
      where: { id: product.id },
      include: {
        category: { select: { id: true, name: true } },
        stocks: {
          select: { branchId: true, stock: true, branch: { select: { name: true } } },
        },
      },
    });
  }

  async findForSync(companyId: string, updatedAfter?: string) {
    const where: any = { companyId, isActive: true };
    if (updatedAfter) {
      const since = new Date(updatedAfter);
      if (!isNaN(since.getTime())) where.updatedAt = { gt: since };
    }

    const products = await this.prisma.product.findMany({
      where,
      include: {
        category: { select: { id: true, name: true } },
        stocks: {
          select: { branchId: true, stock: true, branch: { select: { name: true } } },
        },
      },
      orderBy: { updatedAt: 'asc' },
    });

    return {
      syncedAt: new Date().toISOString(),
      count: products.length,
      products,
    };
  }

  async findAll(companyId: string, categoryId?: string) {
    const key = this.cacheKey(companyId, categoryId);
    const cached = await this.redis.get<any[]>(key);
    if (cached) return cached;

    const where: any = { companyId, isActive: true };
    if (categoryId === 'none') where.categoryId = null;
    else if (categoryId) where.categoryId = categoryId;

    const products = await this.prisma.product.findMany({
      where,
      include: {
        category: { select: { id: true, name: true } },
        stocks: {
          select: { branchId: true, stock: true, branch: { select: { name: true } } },
        },
      },
    });

    await this.redis.set(key, products, this.CACHE_TTL);
    return products;
  }

  async findOne(id: string, companyId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, companyId },
      include: {
        category: { select: { id: true, name: true } },
        stocks: {
          select: { branchId: true, stock: true, branch: { select: { name: true } } },
        },
      },
    });

    if (!product) throw new NotFoundException('Produit non trouvé');
    return product;
  }

  async update(id: string, data: UpdateProductDto, companyId: string) {
    const product = await this.findOne(id, companyId);

    const { stock, branchId, ...productData } = data;

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedProduct = await tx.product.update({
        where: { id: product.id },
        data: productData,
        include: {
          category: { select: { id: true, name: true } },
          stocks: { select: { branchId: true, stock: true, branch: { select: { name: true } } } },
        },
      });

      if (stock !== undefined) {
        const whereStock = branchId
          ? { productId_branchId: { productId: product.id, branchId } }
          : undefined;

        if (whereStock && branchId) {
          await tx.productStock.upsert({
            where: whereStock,
            create: { productId: product.id, branchId, stock },
            update: { stock },
          });
          await tx.stockMovement.create({
            data: {
              productId: product.id,
              branchId,
              quantity: stock,
              type: 'ADJUSTMENT',
              description: 'Mise à jour du stock via édition produit',
            },
          });
        } else {
          // Aucune boutique ciblée : mettre à jour toutes les boutiques
          const branches = await tx.branch.findMany({ where: { companyId }, select: { id: true } });
          for (const branch of branches) {
            await tx.productStock.upsert({
              where: { productId_branchId: { productId: product.id, branchId: branch.id } },
              create: { productId: product.id, branchId: branch.id, stock },
              update: { stock },
            });
            await tx.stockMovement.create({
              data: {
                productId: product.id,
                branchId: branch.id,
                quantity: stock,
                type: 'ADJUSTMENT',
                description: 'Mise à jour du stock via édition produit',
              },
            });
          }
        }
      }

      return updatedProduct;
    });

    await this.invalidate(companyId);
    return updated;
  }

  async archive(id: string, companyId: string) {
    const product = await this.findOne(id, companyId);

    const archived = await this.prisma.product.update({
      where: { id: product.id },
      data: { isActive: false },
    });

    await this.invalidate(companyId);
    return archived;
  }

  async adjustStock(companyId: string, productId: string, data: AdjustStockDto) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, companyId } });
    if (!product) throw new NotFoundException('Produit non trouvé');

    const branch = await this.prisma.branch.findFirst({ where: { id: data.branchId, companyId } });
    if (!branch) throw new NotFoundException('Boutique non trouvée');

    const productStock = await this.prisma.productStock.upsert({
      where: { productId_branchId: { productId, branchId: data.branchId } },
      create: { productId, branchId: data.branchId, stock: 0 },
      update: {},
    });

    if (productStock.stock + data.quantity < 0) {
      throw new BadRequestException('Le stock résultant ne peut pas être négatif.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      let updatedStock;

      if (data.quantity < 0) {
        const updateResult = await tx.productStock.updateMany({
          where: {
            productId,
            branchId: data.branchId,
            stock: { gte: Math.abs(data.quantity) },
          },
          data: { stock: { increment: data.quantity } },
        });

        if (updateResult.count !== 1) {
          throw new BadRequestException('Le stock resultant ne peut pas etre negatif.');
        }

        updatedStock = await tx.productStock.findUniqueOrThrow({
          where: { productId_branchId: { productId, branchId: data.branchId } },
        });
      } else {
        updatedStock = await tx.productStock.update({
          where: { productId_branchId: { productId, branchId: data.branchId } },
          data: { stock: { increment: data.quantity } },
        });
      }

      const movement = await tx.stockMovement.create({
        data: {
          productId,
          branchId: data.branchId,
          quantity: data.quantity,
          type: data.type,
          description: data.description || 'Ajustement manuel du stock',
        },
      });

      return { productStock: updatedStock, movement };
    });

    await this.invalidate(companyId);
    return result;
  }

  async getStockMovements(companyId: string, productId: string, branchId?: string) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, companyId } });
    if (!product) throw new NotFoundException('Produit non trouvé');

    const whereClause: any = { productId };
    if (branchId) whereClause.branchId = branchId;

    return this.prisma.stockMovement.findMany({
      where: whereClause,
      include: { branch: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getTopSellingProducts(companyId: string) {
    const result = await this.prisma.saleItem.groupBy({
      by: ['productId'],
      where: { sale: { companyId } },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 7,
    });

    const productIds = result.map((item) => item.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, companyId },
    });

    return {
      topProducts: result.map((item) => {
        const product = products.find((p) => p.id === item.productId);
        return { name: product?.name ?? 'Produit inconnu', quantity: item._sum.quantity ?? 0 };
      }),
    };
  }

  async getProductCount(companyId: string) {
    return this.prisma.product.count({ where: { companyId } });
  }

  async getProfitabilityKpis(companyId: string, branchId?: string, from?: string, to?: string) {
    const dateFilter: any = {};
    if (from) dateFilter.gte = new Date(from);
    if (to)   dateFilter.lte = new Date(to);

    const whereClause: any = {
      sale: {
        companyId,
        creditNote: { is: null },
        ...(branchId ? { branchId } : {}),
        ...(Object.keys(dateFilter).length ? { createdAt: dateFilter } : {}),
      },
    };

    const saleItems = await this.prisma.saleItem.findMany({
      where: whereClause,
      select: {
        quantity: true,
        price: true,
        product: { select: { costPrice: true } },
      },
    });

    let revenue = 0;
    let cogs = 0;     // Cost of Goods Sold
    let itemsWithCost = 0;

    for (const item of saleItems) {
      const lineRevenue = item.price * item.quantity;
      revenue += lineRevenue;
      if (item.product.costPrice != null) {
        cogs += item.product.costPrice * item.quantity;
        itemsWithCost++;
      }
    }

    const grossProfit = revenue - cogs;
    const grossMarginRate = revenue > 0 ? (grossProfit / revenue) * 100 : 0;

    return {
      revenue:          Math.round(revenue * 100) / 100,
      cogs:             Math.round(cogs * 100) / 100,
      grossProfit:      Math.round(grossProfit * 100) / 100,
      grossMarginRate:  Math.round(grossMarginRate * 100) / 100,
      itemsWithCostPct: saleItems.length > 0
        ? Math.round((itemsWithCost / saleItems.length) * 100)
        : 0,
      period: { from: from ?? null, to: to ?? null },
    };
  }

  async getProductProfitability(companyId: string, branchId?: string, limit = 20) {
    const whereClause: any = {
      sale: {
        companyId,
        creditNote: { is: null },
        ...(branchId ? { branchId } : {}),
      },
    };

    const items = await this.prisma.saleItem.findMany({
      where: whereClause,
      select: {
        quantity: true,
        price: true,
        product: { select: { id: true, name: true, costPrice: true } },
      },
    });

    const map = new Map<string, {
      productId: string; name: string;
      revenue: number; cogs: number; quantity: number; costPrice: number | null;
    }>();

    for (const item of items) {
      const key = item.product.id;
      const existing = map.get(key) ?? {
        productId: key,
        name: item.product.name,
        revenue: 0, cogs: 0, quantity: 0,
        costPrice: item.product.costPrice,
      };
      existing.revenue   += item.price * item.quantity;
      existing.cogs      += (item.product.costPrice ?? 0) * item.quantity;
      existing.quantity  += item.quantity;
      map.set(key, existing);
    }

    return Array.from(map.values())
      .map((p) => ({
        ...p,
        grossProfit:     Math.round((p.revenue - p.cogs) * 100) / 100,
        grossMarginRate: p.revenue > 0
          ? Math.round(((p.revenue - p.cogs) / p.revenue) * 10000) / 100
          : 0,
        revenue:  Math.round(p.revenue * 100) / 100,
        cogs:     Math.round(p.cogs * 100) / 100,
      }))
      .sort((a, b) => b.grossProfit - a.grossProfit)
      .slice(0, limit);
  }

  async getUserPerformance(
    companyId: string,
    branchId?: string,
    from?: string,
    to?: string,
  ) {
    const dateFilter: any = {};
    if (from) dateFilter.gte = new Date(from);
    if (to)   dateFilter.lte = new Date(to);

    const whereClause: any = {
      companyId,
      creditNote: { is: null },
      cashierId: { not: null },
      ...(branchId ? { branchId } : {}),
      ...(Object.keys(dateFilter).length ? { createdAt: dateFilter } : {}),
    };

    const sales = await this.prisma.sale.findMany({
      where: whereClause,
      select: {
        total: true,
        cashierId: true,
        cashier: { select: { id: true, name: true, role: true } },
        products: {
          select: {
            quantity: true,
            price: true,
            product: { select: { costPrice: true } },
          },
        },
      },
    });

    const map = new Map<string, {
      userId: string; name: string; role: string;
      salesCount: number; revenue: number; cogs: number; itemsSold: number;
    }>();

    for (const sale of sales) {
      if (!sale.cashierId || !sale.cashier) continue;
      const key = sale.cashierId;
      const existing = map.get(key) ?? {
        userId: sale.cashier.id,
        name: sale.cashier.name,
        role: sale.cashier.role,
        salesCount: 0, revenue: 0, cogs: 0, itemsSold: 0,
      };
      existing.salesCount++;
      existing.revenue += sale.total;
      for (const item of sale.products) {
        existing.itemsSold += item.quantity;
        existing.cogs += (item.product.costPrice ?? 0) * item.quantity;
      }
      map.set(key, existing);
    }

    return Array.from(map.values())
      .map((u) => ({
        ...u,
        averageBasket:   u.salesCount > 0
          ? Math.round((u.revenue / u.salesCount) * 100) / 100
          : 0,
        grossProfit:     Math.round((u.revenue - u.cogs) * 100) / 100,
        grossMarginRate: u.revenue > 0
          ? Math.round(((u.revenue - u.cogs) / u.revenue) * 10000) / 100
          : 0,
        revenue:  Math.round(u.revenue * 100) / 100,
        cogs:     Math.round(u.cogs * 100) / 100,
      }))
      .sort((a, b) => b.revenue - a.revenue);
  }

  async getStockKpis(companyId: string, branchId?: string, lowStockThreshold = 5) {
    const branchFilter = branchId ? { branchId } : {};

    const [outOfStock, lowStock, stockValue, nearlyOut] = await Promise.all([
      // Produits en rupture (trackStock=true, stock=0)
      this.prisma.productStock.count({
        where: {
          ...branchFilter,
          stock: 0,
          product: { companyId, isActive: true, trackStock: true },
        },
      }),

      // Produits en stock faible (0 < stock <= seuil)
      this.prisma.productStock.count({
        where: {
          ...branchFilter,
          stock: { gt: 0, lte: lowStockThreshold },
          product: { companyId, isActive: true, trackStock: true },
        },
      }),

      // Valeur totale du stock (stock × costPrice si disponible, sinon price)
      this.prisma.productStock.findMany({
        where: {
          ...branchFilter,
          stock: { gt: 0 },
          product: { companyId, isActive: true, trackStock: true },
        },
        select: { stock: true, product: { select: { price: true, costPrice: true } } },
      }),

      // Top 10 produits les plus proches de la rupture
      this.prisma.productStock.findMany({
        where: {
          ...branchFilter,
          stock: { gt: 0 },
          product: { companyId, isActive: true, trackStock: true },
        },
        select: {
          stock: true,
          branchId: true,
          branch: { select: { name: true } },
          product: { select: { id: true, name: true, price: true, costPrice: true } },
        },
        orderBy: { stock: 'asc' },
        take: 10,
      }),
    ]);

    const totalStockValue = stockValue.reduce(
      (sum, row) => sum + row.stock * (row.product.costPrice ?? row.product.price),
      0,
    );
    const totalStockRetailValue = stockValue.reduce(
      (sum, row) => sum + row.stock * row.product.price,
      0,
    );

    return {
      outOfStock,
      lowStock,
      totalStockValue: Math.round(totalStockValue * 100) / 100,
      totalStockRetailValue: Math.round(totalStockRetailValue * 100) / 100,
      nearlyOutOfStock: nearlyOut.map((r) => ({
        productId: r.product.id,
        productName: r.product.name,
        stock: r.stock,
        branchId: r.branchId,
        branchName: r.branch.name,
        costPrice: r.product.costPrice,
        price: r.product.price,
      })),
    };
  }
}

// src/sale/sale.service.ts

import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { startOfDay, endOfDay ,startOfMonth, endOfMonth , startOfWeek , endOfWeek} from 'date-fns';
import { toZonedTime  } from 'date-fns-tz';
import { Sale } from '@prisma/client';

@Injectable()
export class SaleService {
  private readonly logger = new Logger(SaleService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Créer une vente avec les produits associés
   */
  async create(companyId: string, data: CreateSaleDto): Promise<Sale> {
    if (!data.products || data.products.length === 0) {
      throw new BadRequestException('Aucun produit fourni pour la vente.');
    }

    const total = data.products.reduce(
      (acc, item) => acc + item.price * item.quantity,
      0,
    );

    return this.prisma.sale.create({
      data: {
        companyId,
        total,
        products: {
          create: data.products.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            price: item.price,
          })),
        },
      },
      include: {
        products: true,
      },
    });
  }

  /**
   * Récupérer toutes les ventes d'une entreprise
   */
  async findAll(companyId: string): Promise<Sale[]> {
    return this.prisma.sale.findMany({
      where: { companyId },
      include: {
        products: true,
      },
    });
  }

  /**
   * Récupérer une vente précise (sécurisée par companyId)
   */
  async findOne(id: string, companyId: string): Promise<Sale | null> {
    return this.prisma.sale.findFirst({
      where: { id, companyId },
      include: {
        products: true,
      },
    });
  }

  /**
   * Total des ventes pour aujourd’hui (heure de Dakar)
   */
  async getTodayTotal(companyId: string): Promise<{
    date: Date;
    total: number;
    count: number;
  }> {
    const timeZone = 'Africa/Dakar';
    const now = new Date();
    const zonedDate = toZonedTime(now, timeZone);

    const start = startOfDay(zonedDate);
    const end = endOfDay(zonedDate);

    const { _sum, _count } = await this.prisma.sale.aggregate({
      where: {
        companyId,
        createdAt: {
          gte: start,
          lte: end,
        },
      },
      _sum: { total: true },
      _count: true,
    });

    return {
      date: zonedDate,
      total: _sum.total ?? 0,
      count: _count,
    };
  }


    async getMonthlyTotal(companyId: string): Promise<{
      month: Date;
      total: number;
      count: number;
    }> {
      const timeZone = 'Africa/Dakar';
      const now = new Date();
      const zonedDate = toZonedTime(now, timeZone);

      const start = startOfMonth(zonedDate);
      const end = endOfMonth(zonedDate);

      const { _sum, _count } = await this.prisma.sale.aggregate({
        where: {
          companyId,
          createdAt: {
            gte: start,
            lte: end,
          },
        },
        _sum: { total: true },
        _count: true,
      });

      return {
        month: zonedDate,
        total: _sum.total ?? 0,
        count: _count,
      };
    }



    async getSalesByDayThisWeek(companyId: string) {
      const timeZone = 'Africa/Dakar';
      const now = new Date();
      const zonedNow = toZonedTime(now, timeZone);

      const start = toZonedTime(startOfWeek(zonedNow, { weekStartsOn: 1 }), timeZone); // Lundi
      const end = toZonedTime(endOfWeek(zonedNow, { weekStartsOn: 1 }), timeZone);     // Dimanche

      const sales = await this.prisma.sale.findMany({
        where: {
          companyId,
          createdAt: {
            gte: start,
            lte: end,
          },
        },
      });

      const salesByDay = Array(7).fill(0); // Index 0 = Lundi, 6 = Dimanche

      for (const sale of sales) {
        const localDate = toZonedTime(sale.createdAt, timeZone);
        const day = localDate.getDay(); // 0 = Dimanche → on le remap à 6
        const index = day === 0 ? 6 : day - 1; // 0 = Lundi
        salesByDay[index] += sale.total;
      }

      return {
        week: { start, end },
        days: salesByDay, // Exemple : [12000, 18000, 8000, 22000, 0, 0, 0]
      };
    }


    async getMonthlyRevenueSummary(companyId: string) {
      const now = new Date();
      const startMonth = new Date(now.getFullYear(), 0, 1); // Janvier
      const endMonth = new Date(now.getFullYear(), 11, 31, 23, 59, 59); // Décembre

      const sales = await this.prisma.sale.findMany({
        where: {
          companyId,
          createdAt: {
            gte: startMonth,
            lte: endMonth,
          },
        },
      });

      const monthly = Array(12).fill(0);

      sales.forEach((sale) => {
        const month = new Date(sale.createdAt).getMonth(); // 0 = Jan
        monthly[month] += sale.total;
      });

      return { revenues: monthly };
    }


  
}

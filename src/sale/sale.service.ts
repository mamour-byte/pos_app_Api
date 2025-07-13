// src/sale/sale.service.ts

import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { startOfDay, endOfDay } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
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

    this.logger.log(
      `🕒 Date filtrée entre : ${start.toISOString()} et ${end.toISOString()}`,
    );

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
}

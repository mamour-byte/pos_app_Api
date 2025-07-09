// src/sale/sale.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateSaleDto } from './dto/create-sale.dto';

@Injectable()
export class SaleService {
  constructor(private readonly prisma: PrismaService) {}

  async create(companyId: string, data: CreateSaleDto) {
    if (!data.products || data.products.length === 0) {
      throw new BadRequestException('Aucun produit fourni pour la vente.');
    }

    const total = data.products.reduce((acc, item) => acc + item.price * item.quantity, 0);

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

  async findAll(companyId: string) {
    return this.prisma.sale.findMany({
      where: { companyId },
      include: {
        products: true,
      },
    });
  }

  async findOne(id: string) {
    return this.prisma.sale.findUnique({
      where: { id },
      include: {
        products: true,
      },
    });
  }
}

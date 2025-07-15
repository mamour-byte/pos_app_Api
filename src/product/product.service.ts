import { Injectable, NotFoundException ,ConflictException ,InternalServerErrorException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { Prisma } from '@prisma/client';


@Injectable()
export class ProductService {
  constructor(private readonly prisma: PrismaService) {}

  async create(companyId: string, data: CreateProductDto) {
    return this.prisma.product.create({
      data: {
        ...data,
        companyId,
      },
    });
  }

  async findAll(companyId: string) {
    return this.prisma.product.findMany({
      where: { companyId },
    });
  }


  // product.service.ts
    async update(id: string, data: UpdateProductDto, companyId: string) {
    const product = await this.prisma.product.findUnique({ where: { id } });

    if (!product || product.companyId !== companyId) {
        throw new NotFoundException('Produit non trouvé ou accès interdit');
    }

    return await this.prisma.product.updateMany({
      where: {id,companyId}, data,
    });

    }


    async archive(id: string, companyId: string) {
      const product = await this.prisma.product.findUnique({ where: { id } });

      if (!product || product.companyId !== companyId) {
        throw new NotFoundException('Produit non trouvé ou accès interdit');
      }

      return await this.prisma.product.update({
        where: { id },
        data: { isActive: false },
      });
    }


    async getTopSellingProducts(companyId: string) {
      const result = await this.prisma.saleItem.groupBy({
        by: ['productId'],
        where: {
          sale: {
            companyId,
          },
        },
        _sum: {
          quantity: true,
        },
        orderBy: {
          _sum: {
            quantity: 'desc',
          },
        },
        take: 7,
      });

      const productIds = result.map((r) => r.productId);

      const products = await this.prisma.product.findMany({
        where: {
          id: {
            in: productIds,
          },
        },
      });

      const enriched = result.map((r) => {
        const product = products.find((p) => p.id === r.productId);
        return {
          name: product?.name ?? "Produit inconnu",
          quantity: r._sum.quantity ?? 0,
        };
      });

      return { topProducts: enriched };
    }

    async getProductCount(companyId: string) {
      return this.prisma.product.count({
        where: { companyId },
      });
    }

    async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
    });
    if (!product) throw new NotFoundException('Produit non trouvé');
    return product;
  }



}

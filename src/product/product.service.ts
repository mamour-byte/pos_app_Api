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

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
    });
    if (!product) throw new NotFoundException('Produit non trouvé');
    return product;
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



}

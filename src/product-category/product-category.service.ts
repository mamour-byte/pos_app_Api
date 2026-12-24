import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class ProductCategoryService {
  constructor(private readonly prisma: PrismaService) {}

  async create(companyId: string, data: CreateCategoryDto) {
    const exists = await this.prisma.productCategory.findUnique({
      where: { name_companyId: { name: data.name, companyId } },
    });
    if (exists) throw new ConflictException('Une catégorie avec ce nom existe déjà');

    return this.prisma.productCategory.create({
      data: { name: data.name, companyId },
    });
  }

  async findAll(companyId: string) {
    return this.prisma.productCategory.findMany({
      where: { companyId },
      include: { _count: { select: { products: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async update(id: string, companyId: string, data: UpdateCategoryDto) {
    const category = await this.prisma.productCategory.findFirst({ where: { id, companyId } });
    if (!category) throw new NotFoundException('Catégorie non trouvée');

    return this.prisma.productCategory.update({ where: { id }, data });
  }

  async remove(id: string, companyId: string) {
    const category = await this.prisma.productCategory.findFirst({ where: { id, companyId } });
    if (!category) throw new NotFoundException('Catégorie non trouvée');

    // Détacher les produits avant suppression
    await this.prisma.product.updateMany({
      where: { categoryId: id },
      data: { categoryId: null },
    });

    return this.prisma.productCategory.delete({ where: { id } });
  }
}

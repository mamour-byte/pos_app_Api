import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoryService {
  constructor(private readonly prisma: PrismaService) {}

  async create(companyId: string, data: CreateCategoryDto) {
    const existing = await this.prisma.category.findUnique({
      where: { name_companyId: { name: data.name, companyId } },
    });

    if (existing) {
      throw new ConflictException('Une catégorie avec ce nom existe déjà.');
    }

    return this.prisma.category.create({
      data: {
        name: data.name,
        companyId,
      },
    });
  }

  async findAll(companyId: string) {
    return this.prisma.category.findMany({
      where: { companyId },
      include: { _count: { select: { products: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string, companyId: string) {
    const category = await this.prisma.category.findFirst({
      where: { id, companyId },
      include: { _count: { select: { products: true } } },
    });

    if (!category) {
      throw new NotFoundException('Catégorie non trouvée.');
    }

    return category;
  }

  async update(id: string, companyId: string, data: UpdateCategoryDto) {
    const category = await this.prisma.category.findFirst({
      where: { id, companyId },
    });

    if (!category) {
      throw new NotFoundException('Catégorie non trouvée.');
    }

    if (data.name && data.name !== category.name) {
      const existing = await this.prisma.category.findUnique({
        where: { name_companyId: { name: data.name, companyId } },
      });
      if (existing) {
        throw new ConflictException('Une catégorie avec ce nom existe déjà.');
      }
    }

    return this.prisma.category.update({
      where: { id },
      data,
    });
  }

  async remove(id: string, companyId: string) {
    const category = await this.prisma.category.findFirst({
      where: { id, companyId },
      include: { _count: { select: { products: true } } },
    });

    if (!category) {
      throw new NotFoundException('Catégorie non trouvée.');
    }

    if (category._count.products > 0) {
      throw new ConflictException(
        'Impossible de supprimer une catégorie contenant des produits.',
      );
    }

    return this.prisma.category.delete({ where: { id } });
  }
}

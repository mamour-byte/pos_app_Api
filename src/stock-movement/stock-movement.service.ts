import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto';

@Injectable()
export class StockMovementService {
  constructor(private readonly prisma: PrismaService) {}

  async create(companyId: string, data: CreateStockMovementDto) {
    const product = await this.prisma.product.findFirst({
      where: { id: data.productId, companyId },
    });

    if (!product) {
      throw new NotFoundException('Produit non trouvé.');
    }

    if (!product.isStockManaged) {
      throw new BadRequestException('Ce produit ne gère pas le stock.');
    }

    let newStock = product.stock;

    if (data.type === 'in') {
      newStock += data.quantity;
    } else if (data.type === 'out') {
      if (product.stock < data.quantity) {
        throw new BadRequestException('Stock insuffisant.');
      }
      newStock -= data.quantity;
    } else if (data.type === 'adjustment') {
      newStock = data.quantity;
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id: data.productId },
        data: { stock: newStock },
      });

      return tx.stockMovement.create({
        data: {
          productId: data.productId,
          type: data.type,
          quantity: data.quantity,
          reason: data.reason,
        },
        include: { product: { select: { name: true, stock: true } } },
      });
    });
  }

  async findByProduct(productId: string, companyId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, companyId },
    });

    if (!product) {
      throw new NotFoundException('Produit non trouvé.');
    }

    return this.prisma.stockMovement.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
      include: { product: { select: { name: true } } },
    });
  }

  async getLowStockProducts(companyId: string, threshold: number = 5) {
    return this.prisma.product.findMany({
      where: {
        companyId,
        isStockManaged: true,
        isActive: true,
        stock: { lte: threshold },
      },
      orderBy: { stock: 'asc' },
      include: { category: { select: { name: true } } },
    });
  }
}

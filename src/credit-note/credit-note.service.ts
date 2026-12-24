import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCreditNoteDto } from './dto/create-credit-note.dto';

@Injectable()
export class CreditNoteService {
  constructor(private readonly prisma: PrismaService) {}

  async createFromSale(
    saleId: string,
    companyId: string,
    issuedById: string,
    dto: CreateCreditNoteDto,
  ) {
    // 1. Charger la vente originale
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, companyId },
      include: {
        products: true,
        creditNote: { select: { id: true } },
      },
    });

    if (!sale) throw new NotFoundException('Vente introuvable.');
    if (sale.creditNote) {
      throw new BadRequestException('Un avoir existe déjà pour cette vente.');
    }
    if (!sale.branchId) {
      throw new BadRequestException('La vente ne possède pas de boutique associée.');
    }

    // 2. Valider les items demandés vs les items de la vente
    const saleItemMap = new Map(
      sale.products.map((p) => [p.productId, p]),
    );

    const creditItems: { productId: string; quantity: number; unitPrice: number; totalPrice: number }[] = [];
    let totalAmount = 0;

    for (const item of dto.items) {
      const saleItem = saleItemMap.get(item.productId);
      if (!saleItem) {
        throw new BadRequestException(
          `Le produit ${item.productId} ne fait pas partie de la vente originale.`,
        );
      }
      if (item.quantity > saleItem.quantity) {
        throw new BadRequestException(
          `La quantité retournée (${item.quantity}) dépasse la quantité vendue (${saleItem.quantity}) pour le produit ${item.productId}.`,
        );
      }
      const total = saleItem.price * item.quantity;
      creditItems.push({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: saleItem.price,
        totalPrice: total,
      });
      totalAmount += total;
    }

    // 3. Générer un numéro d'avoir unique
    const number = await this.generateCreditNoteNumber(companyId);

    // 4. Créer l'avoir en transaction + réintégrer le stock
    return this.prisma.$transaction(async (tx) => {
      const creditNote = await tx.creditNote.create({
        data: {
          number,
          originalSaleId: saleId,
          companyId,
          branchId: sale.branchId!,
          issuedById,
          reason: dto.reason,
          totalAmount,
          remainingAmount: totalAmount,
          status: 'OPEN',
          items: {
            create: creditItems,
          },
        },
        include: {
          items: {
            include: { product: { select: { id: true, name: true } } },
          },
          originalSale: { select: { id: true, total: true, createdAt: true } },
          issuedBy: { select: { id: true, name: true } },
        },
      });

      // Réintégrer le stock pour les produits trackés
      for (const item of creditItems) {
        const product = await tx.product.findUnique({
          where: { id: item.productId },
          select: { trackStock: true },
        });

        if (product?.trackStock) {
          await tx.productStock.upsert({
            where: {
              productId_branchId: {
                productId: item.productId,
                branchId: sale.branchId!,
              },
            },
            create: {
              productId: item.productId,
              branchId: sale.branchId!,
              stock: item.quantity,
            },
            update: { stock: { increment: item.quantity } },
          });

          await tx.stockMovement.create({
            data: {
              productId: item.productId,
              branchId: sale.branchId!,
              quantity: item.quantity,
              type: 'RETURN',
              description: `Avoir ${number} - retour sur vente #${saleId}`,
              saleId,
            },
          });
        }
      }

      return creditNote;
    });
  }

  async findAll(companyId: string, branchId?: string) {
    return this.prisma.creditNote.findMany({
      where: {
        companyId,
        ...(branchId ? { branchId } : {}),
      },
      include: {
        items: {
          include: { product: { select: { id: true, name: true } } },
        },
        originalSale: { select: { id: true, total: true, createdAt: true } },
        issuedBy: { select: { id: true, name: true } },
        usedOnSale: { select: { id: true, total: true, createdAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, companyId: string) {
    const creditNote = await this.prisma.creditNote.findFirst({
      where: { id, companyId },
      include: {
        items: {
          include: { product: { select: { id: true, name: true } } },
        },
        originalSale: { select: { id: true, total: true, createdAt: true } },
        issuedBy: { select: { id: true, name: true } },
        usedOnSale: { select: { id: true, total: true, createdAt: true } },
      },
    });
    if (!creditNote) throw new NotFoundException('Avoir introuvable.');
    return creditNote;
  }

  private async generateCreditNoteNumber(companyId: string): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.creditNote.count({
      where: { companyId },
    });
    const seq = String(count + 1).padStart(4, '0');
    return `AV-${year}-${seq}`;
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class InvoiceService {
  constructor(private readonly prisma: PrismaService) {}

  async generateForSale(saleId: string, companyId: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, companyId, status: 'completed' },
      include: {
        products: {
          include: { product: { select: { name: true } } },
        },
      },
    });

    if (!sale) {
      throw new NotFoundException('Vente non trouvée ou annulée.');
    }

    const existingInvoice = await this.prisma.invoice.findUnique({
      where: { saleId },
    });

    if (existingInvoice) {
      return this.prisma.invoice.findUnique({
        where: { id: existingInvoice.id },
        include: { items: true, sale: true },
      });
    }

    const invoiceNumber = await this.generateInvoiceNumber(companyId);

    return this.prisma.invoice.create({
      data: {
        invoiceNumber,
        saleId,
        companyId,
        total: sale.total,
        items: {
          create: sale.products.map((item) => ({
            productName: item.product.name,
            quantity: item.quantity,
            unitPrice: item.price,
            lineTotal: item.price * item.quantity,
          })),
        },
      },
      include: { items: true, sale: true },
    });
  }

  async findAll(companyId: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;

    const [invoices, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { companyId },
        include: { items: true, sale: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.invoice.count({ where: { companyId } }),
    ]);

    return {
      data: invoices,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, companyId: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, companyId },
      include: {
        items: true,
        sale: {
          include: {
            products: {
              include: { product: { select: { name: true } } },
            },
          },
        },
        company: {
          select: { name: true, address: true, phone: true, email: true },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException('Facture non trouvée.');
    }

    return invoice;
  }

  async findByInvoiceNumber(invoiceNumber: string, companyId: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { invoiceNumber, companyId },
      include: {
        items: true,
        sale: true,
        company: {
          select: { name: true, address: true, phone: true, email: true },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException('Facture non trouvée.');
    }

    return invoice;
  }

  private async generateInvoiceNumber(companyId: string): Promise<string> {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');

    const lastInvoice = await this.prisma.invoice.findFirst({
      where: {
        companyId,
        invoiceNumber: { startsWith: `FAC-${year}${month}` },
      },
      orderBy: { invoiceNumber: 'desc' },
    });

    let sequence = 1;
    if (lastInvoice) {
      const lastSeq = parseInt(
        lastInvoice.invoiceNumber.split('-').pop() || '0',
        10,
      );
      sequence = lastSeq + 1;
    }

    return `FAC-${year}${month}-${String(sequence).padStart(4, '0')}`;
  }
}

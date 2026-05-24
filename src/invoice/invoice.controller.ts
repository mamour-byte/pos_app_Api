import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  UseGuards,
  Req,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { InvoiceService } from './invoice.service';
import { AuthGuard } from '@nestjs/passport';

@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
@Controller('invoices')
@UseGuards(AuthGuard('jwt'))
export class InvoiceController {
  constructor(private readonly invoiceService: InvoiceService) {}

  @Post('generate/:saleId')
  async generate(@Req() req, @Param('saleId') saleId: string) {
    return this.invoiceService.generateForSale(saleId, req.user.companyId);
  }

  @Get()
  async findAll(
    @Req() req,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const p = page ? parseInt(page, 10) : 1;
    const l = limit ? parseInt(limit, 10) : 20;
    return this.invoiceService.findAll(req.user.companyId, p, l);
  }

  @Get(':id')
  async findOne(@Req() req, @Param('id') id: string) {
    return this.invoiceService.findOne(id, req.user.companyId);
  }

  @Get('number/:invoiceNumber')
  async findByNumber(
    @Req() req,
    @Param('invoiceNumber') invoiceNumber: string,
  ) {
    return this.invoiceService.findByInvoiceNumber(
      invoiceNumber,
      req.user.companyId,
    );
  }
}

// src/sale/sale.controller.ts
import {
  Controller, Get, Post, Param, Body, UseGuards, Req, UsePipes, ValidationPipe ,BadRequestException
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SaleService } from './sale.service';
import { CreateSaleDto } from './dto/create-sale.dto';

@UsePipes(new ValidationPipe({ whitelist: true }))
@UseGuards(AuthGuard('jwt'))
@Controller('sales')
export class SaleController {
  constructor(private readonly saleService: SaleService) {}

  @Post()
    async create(@Req() req, @Body() data: CreateSaleDto) {
    if (!data.products || data.products.length === 0) {
        throw new BadRequestException('Aucun produit fourni pour la vente.');
    }

  const companyId = req.user.companyId;
  return this.saleService.create(companyId, data);
}


  @Get()
  async findAll(@Req() req) {
    const companyId = req.user.companyId;
    return this.saleService.findAll(companyId);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.saleService.findOne(id);
  }
}

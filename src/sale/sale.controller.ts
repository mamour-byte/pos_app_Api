// src/sale/sale.controller.ts

import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Req,
  UsePipes,
  ValidationPipe,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SaleService } from './sale.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { Request } from 'express';
import { SubscriptionGuard } from '../subscription/guards/subscription.guard';

@UsePipes(new ValidationPipe({ whitelist: true }))
@UseGuards(AuthGuard('jwt'))
@Controller('sales')
export class SaleController {
  constructor(private readonly saleService: SaleService) {}

  /**
   * Créer une nouvelle vente
   */
  @UseGuards(SubscriptionGuard)
  @Post()
  async create(@Req() req: Request, @Body() data: CreateSaleDto) {
    const user = req.user as any;
    const companyId = user.companyId;

    if (!data.products || data.products.length === 0) {
      throw new BadRequestException('Aucun produit fourni pour la vente.');
    }

    return this.saleService.create(companyId, data);
  }

  /**
   * Récupérer toutes les ventes de l'entreprise
   */
  @Get()
  async findAll(@Req() req: Request) {
    const user = req.user as any;
    const companyId = user.companyId;
    return this.saleService.findAll(companyId);
  }


  /**
   * Obtenir le total des ventes du jour
   */
  @Get('today-total')
  async getTodayTotal(@Req() req: Request) {
    const user = req.user as any;

    if (!user || !user.companyId) {
      throw new BadRequestException('companyId manquant dans le token JWT.');
    }

    return this.saleService.getTodayTotal(user.companyId);
  }

  /**
   * Obtenir le total des ventes du mois
   */
  @Get('monthly-total')
    async getMonthlyTotal(@Req() req) {
      const companyId = req.user.companyId;
      return this.saleService.getMonthlyTotal(companyId);
    }

   
  @Get('weekly-summary')
    async getWeeklySummary(@Req() req) {
      const companyId = req.user.companyId;
      return this.saleService.getSalesByDayThisWeek(companyId);
    }


  @Get('monthly-revenue-summary')
    async getMonthlyRevenueSummary(@Req() req) {
      return this.saleService.getMonthlyRevenueSummary(req.user.companyId);
    }


  /**
   * Récupérer une vente précise (appartient à l’entreprise)
   */
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: Request) {
    const user = req.user as any;
    const companyId = user.companyId;

    const sale = await this.saleService.findOne(id, companyId);

    if (!sale) {
      throw new NotFoundException('Vente non trouvée.');
    }

    return sale;
  }


  

  

}

import {
  Controller, Get, Post, Param, Body, UseGuards,
  Req, Query, UsePipes, ValidationPipe, NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SaleService } from './sale.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { SyncSalesDto } from './dto/sync-sales.dto';
import { Request } from 'express';
import { SubscriptionGuard } from '../subscription/guards/subscription.guard';

@ApiTags('sales')
@ApiBearerAuth('JWT')
@UsePipes(new ValidationPipe({ whitelist: true }))
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('sales')
export class SaleController {
  constructor(private readonly saleService: SaleService) {}

  @ApiOperation({ summary: 'Créer une vente' })
  @UseGuards(SubscriptionGuard)
  @Post()
  async create(@Req() req: Request, @Body() data: CreateSaleDto) {
    const user = req.user as any;
    return this.saleService.create(user.companyId, user.userId, user.role, user.branchId || null, data);
  }

  @ApiOperation({ summary: 'Synchroniser des ventes hors-ligne' })
  @UseGuards(SubscriptionGuard)
  @Post('sync')
  async syncSales(@Req() req: Request, @Body() data: SyncSalesDto) {
    const user = req.user as any;
    return this.saleService.syncSales(user.companyId, user.userId, user.branchId || null, data);
  }

  @ApiOperation({ summary: 'Lister les ventes (paginé)' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get()
  async findAll(
    @Req() req: Request,
    @Query('branchId') branchId?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.saleService.findAll((req.user as any).companyId, branchId, +page, +limit);
  }

  @ApiOperation({ summary: 'Total des ventes du jour' })
  @Get('today-total')
  async getTodayTotal(@Req() req: Request, @Query('branchId') branchId?: string) {
    return this.saleService.getTodayTotal((req.user as any).companyId, branchId);
  }

  @ApiOperation({ summary: 'Total des ventes du mois' })
  @Get('monthly-total')
  async getMonthlyTotal(@Req() req: Request, @Query('branchId') branchId?: string) {
    return this.saleService.getMonthlyTotal((req.user as any).companyId, branchId);
  }

  @ApiOperation({ summary: 'Récapitulatif hebdomadaire' })
  @Get('weekly-summary')
  async getWeeklySummary(@Req() req: Request, @Query('branchId') branchId?: string) {
    return this.saleService.getSalesByDayThisWeek((req.user as any).companyId, branchId);
  }

  @ApiOperation({ summary: 'Revenus mensuels de l\'année' })
  @Get('monthly-revenue-summary')
  async getMonthlyRevenueSummary(@Req() req: Request, @Query('branchId') branchId?: string) {
    return this.saleService.getMonthlyRevenueSummary((req.user as any).companyId, branchId);
  }

  @ApiOperation({ summary: 'Détail d\'une vente' })
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: Request) {
    const sale = await this.saleService.findOne(id, (req.user as any).companyId);
    if (!sale) throw new NotFoundException('Vente non trouvée.');
    return sale;
  }
}

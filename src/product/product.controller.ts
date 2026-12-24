import {
  Body, Controller, Get, Param, Patch, Post,
  Query, Req, UseGuards, UsePipes, ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { ProductService } from './product.service';
import { AuthenticatedRequest } from '../common/types/authenticated-request';

@ApiTags('products')
@ApiBearerAuth('JWT')
@UsePipes(new ValidationPipe({ whitelist: true }))
@Controller('products')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @ApiOperation({ summary: 'Créer un produit' })
  @Post()
  @Roles('admin', 'manager')
  async create(@Req() req: AuthenticatedRequest, @Body() data: CreateProductDto) {
    const creatorBranchId = req.user.branchId || null;
    return this.productService.create(req.user.companyId, creatorBranchId, data);
  }

  @ApiOperation({ summary: 'Lister les produits actifs' })
  @ApiQuery({ name: 'categoryId', required: false, description: 'Filtrer par catégorie ("none" pour les produits sans catégorie)' })
  @Get()
  async findAll(@Req() req: AuthenticatedRequest, @Query('categoryId') categoryId?: string) {
    return this.productService.findAll(req.user.companyId, categoryId);
  }

  @ApiOperation({ summary: 'Produits modifiés depuis une date (sync offline)' })
  @ApiQuery({ name: 'updatedAfter', required: false, description: 'ISO 8601 — retourne seulement les produits modifiés après cette date' })
  @Get('sync')
  async sync(@Req() req: AuthenticatedRequest, @Query('updatedAfter') updatedAfter?: string) {
    return this.productService.findForSync(req.user.companyId, updatedAfter);
  }

  @ApiOperation({ summary: 'KPIs de stock pour le dashboard' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'lowStockThreshold', required: false, description: 'Seuil stock faible (défaut: 5)' })
  @Get('stock-kpis')
  @Roles('admin', 'manager')
  async getStockKpis(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('lowStockThreshold') threshold?: string,
  ) {
    return this.productService.getStockKpis(
      req.user.companyId,
      branchId,
      threshold ? parseInt(threshold, 10) : 5,
    );
  }

  @ApiOperation({ summary: 'Top 7 produits les plus vendus' })
  @Get('top-products')
  async getTopSellingProducts(@Req() req: AuthenticatedRequest) {
    return this.productService.getTopSellingProducts(req.user.companyId);
  }

  @ApiOperation({ summary: 'KPIs de rentabilité (marge, bénéfice)' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'from', required: false, description: 'Date début ISO 8601' })
  @ApiQuery({ name: 'to', required: false, description: 'Date fin ISO 8601' })
  @Get('profitability-kpis')
  @Roles('admin', 'manager')
  async getProfitabilityKpis(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.productService.getProfitabilityKpis(req.user.companyId, branchId, from, to);
  }

  @ApiOperation({ summary: 'Rentabilité par produit' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get('product-profitability')
  @Roles('admin', 'manager')
  async getProductProfitability(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.productService.getProductProfitability(
      req.user.companyId,
      branchId,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  @ApiOperation({ summary: 'Performance par utilisateur' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'from', required: false, description: 'Date début ISO 8601' })
  @ApiQuery({ name: 'to', required: false, description: 'Date fin ISO 8601' })
  @Get('user-performance')
  @Roles('admin', 'manager')
  async getUserPerformance(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.productService.getUserPerformance(req.user.companyId, branchId, from, to);
  }

  @ApiOperation({ summary: 'Nombre total de produits' })
  @Get('count')
  async getProductCount(@Req() req: AuthenticatedRequest) {
    return {
      total: await this.productService.getProductCount(req.user.companyId),
    };
  }

  @ApiOperation({ summary: 'Détail d\'un produit' })
  @Get(':id')
  async findOne(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.productService.findOne(id, req.user.companyId);
  }

  @ApiOperation({ summary: 'Modifier un produit' })
  @Patch(':id')
  @Roles('admin', 'manager')
  async update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() data: UpdateProductDto,
  ) {
    return this.productService.update(id, data, req.user.companyId);
  }

  @ApiOperation({ summary: 'Archiver un produit' })
  @Patch(':id/archive')
  @Roles('admin', 'manager')
  async archive(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.productService.archive(id, req.user.companyId);
  }

  @ApiOperation({ summary: 'Ajuster le stock manuellement' })
  @Post(':id/adjust-stock')
  @Roles('admin', 'manager')
  async adjustStock(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() data: AdjustStockDto,
  ) {
    return this.productService.adjustStock(req.user.companyId, id, data);
  }

  @ApiOperation({ summary: 'Historique des mouvements de stock' })
  @ApiQuery({ name: 'branchId', required: false })
  @Get(':id/stock-movements')
  @Roles('admin', 'manager')
  async getMovements(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.productService.getStockMovements(req.user.companyId, id, branchId);
  }
}

import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { StockMovementService } from './stock-movement.service';
import { AuthGuard } from '@nestjs/passport';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
@Controller('stock-movements')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class StockMovementController {
  constructor(private readonly stockMovementService: StockMovementService) {}

  @Post()
  @Roles('admin', 'manager')
  async create(@Req() req, @Body() data: CreateStockMovementDto) {
    return this.stockMovementService.create(req.user.companyId, data);
  }

  @Get('product/:productId')
  async findByProduct(@Req() req, @Param('productId') productId: string) {
    return this.stockMovementService.findByProduct(
      productId,
      req.user.companyId,
    );
  }

  @Get('low-stock')
  async getLowStockProducts(
    @Req() req,
    @Query('threshold') threshold?: string,
  ) {
    const t = threshold ? parseInt(threshold, 10) : 5;
    return this.stockMovementService.getLowStockProducts(req.user.companyId, t);
  }
}

import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
  UsePipes,
  ValidationPipe,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ProductService } from './product.service';
import { AuthGuard } from '@nestjs/passport';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@UsePipes(new ValidationPipe({ whitelist: true }))
@Controller('products')
@UseGuards(AuthGuard('jwt'))
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @Post()
  async create(@Req() req, @Body() data: CreateProductDto) {
    try {
      const companyId = req.user.companyId;
      return await this.productService.create(companyId, data);
    } catch (err) {
      console.error('Erreur lors de la création du produit:', err);
      throw new HttpException(
        'Erreur lors de la création du produit',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Get()
  async findAll(@Req() req) {
    const companyId = req.user.companyId;
    return this.productService.findAll(companyId);
  }

  @Get('top-products')
  async getTopSellingProducts(@Req() req) {
    return this.productService.getTopSellingProducts(req.user.companyId);
  }
  @Get('count')
  async getProductCount(@Req() req) {
    return {
      total: await this.productService.getProductCount(req.user.companyId),
    };
  }

  @Get(':id')
  async findOne(@Req() req, @Param('id') id: string) {
    return this.productService.findOne(id, req.user.companyId);
  }

  @Patch(':id')
  async update(
    @Req() req,
    @Param('id') id: string,
    @Body() data: UpdateProductDto,
  ) {
    const companyId = req.user.companyId;
    return this.productService.update(id, data, companyId);
  }

  @Patch(':id/archive')
  async archive(@Req() req, @Param('id') id: string) {
    const companyId = req.user.companyId;
    return this.productService.archive(id, companyId);
  }
}

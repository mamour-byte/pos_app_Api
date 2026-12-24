import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedRequest } from '../common/types/authenticated-request';
import { ProductCategoryService } from './product-category.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiTags('product-categories')
@ApiBearerAuth('JWT')
@UsePipes(new ValidationPipe({ whitelist: true }))
@Controller('product-categories')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class ProductCategoryController {
  constructor(private readonly categoryService: ProductCategoryService) {}

  @ApiOperation({ summary: 'Créer une catégorie' })
  @Post()
  @Roles('admin', 'manager')
  create(@Req() req: AuthenticatedRequest, @Body() data: CreateCategoryDto) {
    return this.categoryService.create(req.user.companyId, data);
  }

  @ApiOperation({ summary: 'Lister les catégories' })
  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.categoryService.findAll(req.user.companyId);
  }

  @ApiOperation({ summary: 'Modifier une catégorie' })
  @Patch(':id')
  @Roles('admin', 'manager')
  update(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() data: UpdateCategoryDto) {
    return this.categoryService.update(id, req.user.companyId, data);
  }

  @ApiOperation({ summary: 'Supprimer une catégorie (détache les produits)' })
  @Delete(':id')
  @Roles('admin', 'manager')
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.categoryService.remove(id, req.user.companyId);
  }
}

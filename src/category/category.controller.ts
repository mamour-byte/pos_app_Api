import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  Req,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { CategoryService } from './category.service';
import { AuthGuard } from '@nestjs/passport';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@UsePipes(new ValidationPipe({ whitelist: true }))
@Controller('categories')
@UseGuards(AuthGuard('jwt'))
export class CategoryController {
  constructor(private readonly categoryService: CategoryService) {}

  @Post()
  async create(@Req() req, @Body() data: CreateCategoryDto) {
    return this.categoryService.create(req.user.companyId, data);
  }

  @Get()
  async findAll(@Req() req) {
    return this.categoryService.findAll(req.user.companyId);
  }

  @Get(':id')
  async findOne(@Req() req, @Param('id') id: string) {
    return this.categoryService.findOne(id, req.user.companyId);
  }

  @Patch(':id')
  async update(
    @Req() req,
    @Param('id') id: string,
    @Body() data: UpdateCategoryDto,
  ) {
    return this.categoryService.update(id, req.user.companyId, data);
  }

  @Delete(':id')
  async remove(@Req() req, @Param('id') id: string) {
    return this.categoryService.remove(id, req.user.companyId);
  }
}

import {
  Body, Controller, Get, Param, Patch, Post,
  Query, Req, UseGuards, UsePipes, ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BranchService } from './branch.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';

@ApiTags('branches')
@ApiBearerAuth('JWT')
@UsePipes(new ValidationPipe({ whitelist: true }))
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('branches')
export class BranchController {
  constructor(private readonly branchService: BranchService) {}

  @ApiOperation({ summary: 'Créer une boutique' })
  @Post()
  @Roles('admin')
  async create(@Req() req, @Body() data: CreateBranchDto) {
    return this.branchService.create(req.user.companyId, data);
  }

  @ApiOperation({ summary: 'Lister les boutiques (paginé)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get()
  async findAll(
    @Req() req,
    @Query('page') page = 1,
    @Query('limit') limit = 50,
  ) {
    return this.branchService.findAll(req.user.companyId, +page, +limit);
  }

  @ApiOperation({ summary: 'Détail d\'une boutique' })
  @Get(':id')
  async findOne(@Req() req, @Param('id') id: string) {
    return this.branchService.findOne(id, req.user.companyId);
  }

  @ApiOperation({ summary: 'Modifier une boutique' })
  @Patch(':id')
  @Roles('admin', 'manager')
  async update(@Req() req, @Param('id') id: string, @Body() data: UpdateBranchDto) {
    return this.branchService.update(id, req.user.companyId, data);
  }
}

import {
  Body, Controller, Get, HttpException, HttpStatus,
  Patch, Post, UseGuards, UsePipes, ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AdminGuard } from '../auth/guards/admin.guard';
import { CompanyService } from './company.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@ApiTags('company')
@ApiBearerAuth('JWT')
@UsePipes(new ValidationPipe({ whitelist: true }))
@Controller('company')
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @ApiOperation({ summary: 'Créer une entreprise (super-admin)' })
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Post()
  async create(@Body() data: CreateCompanyDto) {
    try {
      return await this.companyService.create(data);
    } catch (err) {
      console.error(err);
      throw new HttpException(
        'Erreur lors de la creation',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @ApiOperation({ summary: 'Modifier mon entreprise' })
  @UseGuards(AuthGuard('jwt'))
  @Patch('me')
  async updateCompany(@CurrentUser() user, @Body() data: UpdateCompanyDto) {
    try {
      return await this.companyService.updateByUserId(user.userId, data);
    } catch (err) {
      console.error(err);
      throw new HttpException(
        'Erreur lors de la mise a jour',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @ApiOperation({ summary: 'Informations de mon entreprise' })
  @UseGuards(AuthGuard('jwt'))
  @Get('me')
  async getCompanyForUser(@CurrentUser() user) {
    try {
      return await this.companyService.findByUserId(user.userId);
    } catch (err) {
      console.error(err);
      throw new HttpException(
        'Erreur lors de la recuperation',
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}

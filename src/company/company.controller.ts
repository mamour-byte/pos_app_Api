import {
  Controller,
  Get,
  UseGuards,
  UsePipes,
  ValidationPipe,
  Post,
  Patch,
  Body,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { CompanyService } from './company.service';
import { AuthGuard } from '@nestjs/passport';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@UsePipes(new ValidationPipe({ whitelist: true }))
@Controller('company')
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @UseGuards(AuthGuard('jwt'))
  @Post()
  async create(@Body() data: CreateCompanyDto) {
    try {
      return await this.companyService.create(data);
    } catch (err) {
      console.error(err);
      throw new HttpException(
        'Erreur lors de la création',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @UseGuards(AuthGuard('jwt'))
  @Patch('me')
  async updateCompany(@CurrentUser() user, @Body() data: UpdateCompanyDto) {
    try {
      return await this.companyService.updateByUserId(user.userId, data);
    } catch (err) {
      console.error(err);
      throw new HttpException(
        'Erreur lors de la mise à jour',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('me')
  async getCompanyForUser(@CurrentUser() user) {
    try {
      return await this.companyService.findByUserId(user.userId);
    } catch (err) {
      console.error(err);
      throw new HttpException(
        'Erreur lors de la récupération',
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}

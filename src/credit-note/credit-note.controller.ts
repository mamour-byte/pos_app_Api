import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { CreditNoteService } from './credit-note.service';
import { CreateCreditNoteDto } from './dto/create-credit-note.dto';
import { AuthenticatedRequest } from '../common/types/authenticated-request';

@ApiTags('credit-notes')
@ApiBearerAuth('JWT')
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
@UseGuards(AuthGuard('jwt'))
@Controller()
export class CreditNoteController {
  constructor(private readonly creditNoteService: CreditNoteService) {}

  @ApiOperation({ summary: 'Créer un avoir depuis une vente' })
  @Post('sales/:saleId/credit-note')
  async create(
    @Param('saleId') saleId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateCreditNoteDto,
  ) {
    return this.creditNoteService.createFromSale(
      saleId,
      req.user.companyId,
      req.user.userId,
      dto,
    );
  }

  @ApiOperation({ summary: 'Lister tous les avoirs' })
  @ApiQuery({ name: 'branchId', required: false })
  @Get('credit-notes')
  async findAll(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
  ) {
    return this.creditNoteService.findAll(req.user.companyId, branchId);
  }

  @ApiOperation({ summary: "Détail d'un avoir" })
  @Get('credit-notes/:id')
  async findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.creditNoteService.findOne(id, req.user.companyId);
  }
}

import {
  Body, Controller, Get, Post, Req, UseGuards, UsePipes, ValidationPipe, Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CashSessionService } from './cash-session.service';
import { OpenSessionDto } from './dto/open-session.dto';
import { CloseSessionDto } from './dto/close-session.dto';
import { CreateCashTransactionDto } from './dto/create-transaction.dto';

@ApiTags('cash-sessions')
@ApiBearerAuth('JWT')
@UsePipes(new ValidationPipe({ whitelist: true }))
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('cash-sessions')
export class CashSessionController {
  constructor(private readonly cashSessionService: CashSessionService) {}

  @ApiOperation({ summary: 'Ouvrir une session de caisse' })
  @Post('open')
  async open(@Req() req, @Body() data: OpenSessionDto) {
    return this.cashSessionService.open(req.user.userId, req.user.companyId, req.user.branchId || null, data);
  }

  @ApiOperation({ summary: 'Fermer la session de caisse' })
  @Post('close')
  async close(@Req() req, @Body() data: CloseSessionDto) {
    return this.cashSessionService.close(req.user.userId, data);
  }

  @ApiOperation({ summary: 'Ajouter un mouvement de caisse' })
  @Post('transactions')
  async addTransaction(@Req() req, @Body() data: CreateCashTransactionDto) {
    return this.cashSessionService.addTransaction(req.user.userId, data);
  }

  @ApiOperation({ summary: 'Session en cours' })
  @Get('current')
  async getCurrent(@Req() req) {
    return this.cashSessionService.getCurrentSession(req.user.userId);
  }

  @ApiOperation({ summary: 'Historique des sessions (paginé)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get()
  @Roles('admin', 'manager')
  async getHistory(
    @Req() req,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.cashSessionService.getHistoricalSessions(req.user.companyId, +page, +limit);
  }
}

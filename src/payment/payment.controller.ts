import {
  Body, Controller, Get, HttpException, HttpStatus,
  Logger, Param, Patch, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { Request } from 'express';
import { AdminGuard } from '../auth/guards/admin.guard';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';
import { PaymentService } from './payment.service';

type AuthenticatedRequest = Request & {
  user: { userId: string; companyId: string; role?: string };
};

@ApiTags('payments')
@ApiBearerAuth('JWT')
@Controller('payments')
export class PaymentController {
  private readonly logger = new Logger(PaymentController.name);

  constructor(private readonly paymentService: PaymentService) {}

  @ApiOperation({ summary: 'Créer un paiement' })
  @Post()
  async create(
    @Body() createPaymentDto: CreatePaymentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    try {
      const payment = await this.paymentService.create(
        createPaymentDto,
        req.user,
      );

      return {
        success: true,
        data: payment,
        message: 'Payment created successfully',
      };
    } catch (error) {
      this.logger.error(`Error creating payment: ${error.message}`);
      throw new HttpException(
        {
          success: false,
          message: 'Failed to create payment',
          error: error.message,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @ApiOperation({ summary: 'Détail d\'un paiement' })
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    try {
      const payment = await this.paymentService.findOne(id, req.user);

      return {
        success: true,
        data: payment,
      };
    } catch (error) {
      this.logger.error(`Error fetching payment ${id}: ${error.message}`);
      throw new HttpException(
        {
          success: false,
          message: 'Failed to fetch payment',
          error: error.message,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @ApiOperation({ summary: 'Paiements de l\'utilisateur connecté (paginé)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get('user/all')
  async findByUser(@Req() req: AuthenticatedRequest, @Query('page') page = 1, @Query('limit') limit = 20) {
    try {
      const result = await this.paymentService.findByUser(req.user.userId, +page, +limit);
      return { success: true, ...result };
    } catch (error) {
      this.logger.error(`Error fetching user payments: ${error.message}`);
      throw new HttpException({ success: false, message: 'Failed to fetch payments', error: error.message }, HttpStatus.BAD_REQUEST);
    }
  }

  @ApiOperation({ summary: 'Paiements d\'un abonnement (paginé)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get('subscription/:subscriptionId')
  async findBySubscription(
    @Param('subscriptionId') subscriptionId: string,
    @Req() req: AuthenticatedRequest,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    try {
      const result = await this.paymentService.findBySubscription(subscriptionId, req.user, +page, +limit);
      return { success: true, ...result };
    } catch (error) {
      this.logger.error(`Error fetching subscription payments: ${error.message}`);
      throw new HttpException({ success: false, message: 'Failed to fetch payments', error: error.message }, HttpStatus.BAD_REQUEST);
    }
  }

  @UseGuards(AdminGuard)
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() updatePaymentDto: UpdatePaymentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    try {
      const payment = await this.paymentService.update(
        id,
        updatePaymentDto,
        req.user,
      );

      return {
        success: true,
        data: payment,
        message: 'Payment updated successfully',
      };
    } catch (error) {
      this.logger.error(`Error updating payment ${id}: ${error.message}`);
      throw new HttpException(
        {
          success: false,
          message: 'Failed to update payment',
          error: error.message,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @UseGuards(AdminGuard)
  @Post(':id/complete')
  async completePayment(
    @Param('id') id: string,
    @Body('transactionReference') transactionReference: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    try {
      const payment = await this.paymentService.completePayment(
        id,
        req.user,
        transactionReference,
      );

      return {
        success: true,
        data: payment,
        message: 'Payment completed successfully',
      };
    } catch (error) {
      this.logger.error(`Error completing payment ${id}: ${error.message}`);
      throw new HttpException(
        {
          success: false,
          message: 'Failed to complete payment',
          error: error.message,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @UseGuards(AdminGuard)
  @Post(':id/fail')
  async failPayment(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    try {
      const payment = await this.paymentService.failPayment(id, req.user);

      return {
        success: true,
        data: payment,
        message: 'Payment marked as failed',
      };
    } catch (error) {
      this.logger.error(`Error failing payment ${id}: ${error.message}`);
      throw new HttpException(
        {
          success: false,
          message: 'Failed to mark payment as failed',
          error: error.message,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}

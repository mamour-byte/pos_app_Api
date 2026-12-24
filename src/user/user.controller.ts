import {
  Controller, Get, Post, Delete, Patch, Body, Param,
  UseGuards, Req, Query, UsePipes, ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { UsersService } from './user.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateEmployeeDto, SetPermissionsDto } from './dto/create-employee.dto';
import { AuthenticatedRequest } from '../common/types/authenticated-request';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';

@ApiTags('users')
@ApiBearerAuth('JWT')
@UsePipes(new ValidationPipe({ whitelist: true }))
@Controller('users')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiOperation({ summary: 'Profil de l\'utilisateur connecté' })
  @Get('me')
  async getProfile(@Req() req: AuthenticatedRequest) {
    return this.usersService.findById(req.user.userId);
  }

  @ApiOperation({ summary: 'Permissions effectives de l\'utilisateur connecté' })
  @Get('me/permissions')
  async getMyPermissions(@Req() req: AuthenticatedRequest) {
    return this.usersService.getEffectivePermissions(req.user.userId);
  }

  @ApiOperation({ summary: 'Créer un employé (admin uniquement)' })
  @Post('employees')
  @Roles('admin')
  async createEmployee(@Req() req: AuthenticatedRequest, @Body() data: CreateEmployeeDto) {
    return this.usersService.createEmployee(req.user.companyId, data);
  }

  @ApiOperation({ summary: 'Lister les employés (paginé)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get('employees')
  @Roles('admin')
  async listEmployees(
    @Req() req: AuthenticatedRequest,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.usersService.findEmployeesByCompany(req.user.companyId, +page, +limit);
  }

  @ApiOperation({ summary: 'Supprimer un employé (admin uniquement)' })
  @Delete('employees/:id')
  @Roles('admin')
  async deleteEmployee(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.usersService.deleteEmployee(req.user.companyId, id);
  }

  @ApiOperation({ summary: 'Permissions effectives d\'un employé' })
  @Get('employees/:id/permissions')
  @Roles('admin')
  async getEmployeePermissions(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    // Vérifier que l'employé appartient à la même entreprise
    const employees = await this.usersService.findEmployeesByCompany(req.user.companyId, 1, 1000);
    const belongs = employees.data.some((e) => e.id === id);
    if (!belongs) return { error: 'Employé introuvable' };
    return this.usersService.getEffectivePermissions(id);
  }

  @ApiOperation({ summary: 'Modifier les permissions d\'un employé (admin uniquement)' })
  @Post('employees/:id/permissions')
  @Roles('admin')
  async setEmployeePermissions(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() data: SetPermissionsDto,
  ) {
    return this.usersService.setPermissions(req.user.companyId, id, data.permissions as any);
  }

  @Get('team')
  async getCompanyUsers(@Req() req: AuthenticatedRequest) {
    return this.usersService.getCompanyUsers(req.user.companyId);
  }

  @Post('team')
  @Roles('admin')
  async addUser(@Req() req: AuthenticatedRequest, @Body() data: CreateUserDto) {
    return this.usersService.addUserToCompany(req.user.companyId, data);
  }

  @Patch('team/:userId/role')
  @Roles('admin')
  async updateRole(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Body() data: UpdateUserRoleDto,
  ) {
    return this.usersService.updateUserRole(userId, req.user.companyId, data.role);
  }

  @Delete('team/:userId')
  @Roles('admin')
  async removeUser(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
  ) {
    return this.usersService.removeUserFromCompany(userId, req.user.companyId);
  }
}

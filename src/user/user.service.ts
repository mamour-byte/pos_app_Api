import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizePagination } from '../common/pagination';
import { ROLE_DEFAULT_PERMISSIONS, Permission } from '../common/permissions';
import { getSubscriptionPlanLimits } from '../subscription/subscription-plan.config';
import * as bcrypt from 'bcrypt';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async createUser(data: { email: string; password: string; name: string }) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: data.email },
    });

    if (existingUser) {
      throw new BadRequestException('Email déjà utilisé');
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);
    const company = await this.prisma.company.create({
      data: {
        name: `${data.name} Company`,
        users: {
          create: {
            email: data.email,
            name: data.name,
            password: hashedPassword,
            role: 'admin',
          },
        },
      },
      include: {
        users: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            companyId: true,
          },
        },
      },
    });

    return company.users[0];
  }

  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true, email: true, phoneNumber: true, password: true,
        name: true, role: true, companyId: true, branchId: true,
        loginAttempts: true, lastLoginAttempt: true, isLocked: true, lockExpiresAt: true,
      },
    });
  }

  async findByPhoneNumber(phoneNumber: string) {
    return this.prisma.user.findUnique({
      where: { phoneNumber },
      select: {
        id: true, email: true, phoneNumber: true, pinHash: true,
        name: true, role: true, companyId: true, branchId: true,
        loginAttempts: true, lastLoginAttempt: true, isLocked: true, lockExpiresAt: true,
      },
    });
  }

  async findById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true, email: true, phoneNumber: true, phoneVerifiedAt: true,
        biometricEnabled: true, name: true, role: true, companyId: true,
        company: { select: { id: true, name: true, address: true } },
      },
    });
  }

  async updateUser(id: string, data: Partial<{ email: string; name: string; password: string }>) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    return this.prisma.user.update({ where: { id }, data });
  }

  async addUserToCompany(companyId: string, data: CreateUserDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: data.email },
    });
    if (existingUser) {
      throw new BadRequestException('Cet email est déjà utilisé.');
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);
    return this.prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        password: hashedPassword,
        role: data.role as any,
        companyId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        companyId: true,
        created_at: true,
      },
    });
  }

  async getCompanyUsers(companyId: string) {
    return this.prisma.user.findMany({
      where: { companyId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        created_at: true,
        updated_at: true,
      },
      orderBy: { created_at: 'desc' },
    });
  }

  async updateUserRole(userId: string, companyId: string, role: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, companyId },
    });
    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé dans cette entreprise.');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: { role: role as any },
      select: { id: true, name: true, email: true, role: true },
    });
  }

  async removeUserFromCompany(userId: string, companyId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, companyId },
    });
    if (!user) {
      throw new NotFoundException('Utilisateur non trouvé dans cette entreprise.');
    }

    const adminCount = await this.prisma.user.count({
      where: { companyId, role: 'admin' },
    });
    if (user.role === 'admin' && adminCount <= 1) {
      throw new BadRequestException('Impossible de supprimer le dernier administrateur.');
    }

    return this.prisma.user.delete({ where: { id: userId } });
  }

  // ─── Création d'un employé avec vérification d'abonnement ───────────────────

  async createEmployee(companyId: string, data: any) {
    // 1. Vérifier l'abonnement actif et ses limites
    await this.assertUserLimitNotReached(companyId);

    // 2. Vérifier unicité téléphone
    if (data.phoneNumber) {
      const existingPhone = await this.prisma.user.findUnique({
        where: { phoneNumber: data.phoneNumber },
        select: { id: true },
      });
      if (existingPhone) throw new BadRequestException('Numéro de téléphone déjà utilisé.');
    }

    // 3. Vérifier la boutique
    const branch = await this.prisma.branch.findFirst({
      where: { id: data.branchId, companyId },
    });
    if (!branch) {
      throw new BadRequestException("La boutique spécifiée est invalide ou n'appartient pas à votre entreprise.");
    }

    const pinHash = await bcrypt.hash(data.pin, 10);

    return this.prisma.user.create({
      data: {
        phoneNumber: data.phoneNumber,
        name: data.name,
        pinHash,
        role: data.role,
        companyId,
        branchId: data.branchId,
      },
      select: {
        id: true, name: true, phoneNumber: true,
        role: true, companyId: true, branchId: true, created_at: true,
      },
    });
  }

  async deleteEmployee(companyId: string, employeeId: string) {
    const employee = await this.prisma.user.findFirst({
      where: { id: employeeId, companyId },
    });

    if (!employee) throw new NotFoundException('Employé introuvable.');
    if (employee.role === 'admin') {
      throw new ForbiddenException("L'administrateur ne peut pas être supprimé.");
    }

    // Révoquer les tokens avant suppression
    await this.prisma.refreshToken.updateMany({
      where: { userId: employeeId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return this.prisma.user.delete({ where: { id: employeeId } });
  }

  async findEmployeesByCompany(companyId: string, page = 1, limit = 20) {
    const pagination = normalizePagination({ page, limit, defaultLimit: 20, maxLimit: 100 });
    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where: { companyId },
        select: {
          id: true, name: true, phoneNumber: true, role: true,
          companyId: true, branchId: true,
          branch: { select: { id: true, name: true } },
          created_at: true,
        },
        orderBy: { created_at: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.user.count({ where: { companyId } }),
    ]);

    return {
      data,
      meta: {
        total,
        page: pagination.page,
        limit: pagination.limit,
        totalPages: Math.ceil(total / pagination.limit),
      },
    };
  }

  // ─── Permissions granulaires ─────────────────────────────────────────────────

  /**
   * Retourne les permissions effectives d'un utilisateur :
   * défauts du rôle + overrides individuels appliqués par dessus.
   */
  async getEffectivePermissions(userId: string): Promise<Permission[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, permissions: true },
    });
    if (!user) throw new NotFoundException('Utilisateur introuvable');

    const defaults = new Set<Permission>(ROLE_DEFAULT_PERMISSIONS[user.role] ?? []);

    for (const override of user.permissions) {
      if (override.granted) {
        defaults.add(override.permission as Permission);
      } else {
        defaults.delete(override.permission as Permission);
      }
    }

    return Array.from(defaults);
  }

  /**
   * Remplace les overrides de permissions d'un utilisateur.
   * Seules les permissions qui divergent des defaults du rôle sont stockées.
   */
  async setPermissions(
    companyId: string,
    employeeId: string,
    permissions: { permission: Permission; granted: boolean }[],
  ) {
    const employee = await this.prisma.user.findFirst({
      where: { id: employeeId, companyId },
      select: { id: true, role: true },
    });
    if (!employee) throw new NotFoundException('Employé introuvable.');
    if (employee.role === 'admin') {
      throw new ForbiddenException("Les permissions de l'administrateur ne peuvent pas être modifiées.");
    }

    // Upsert chaque permission
    await this.prisma.$transaction(
      permissions.map(({ permission, granted }) =>
        this.prisma.userPermission.upsert({
          where: { userId_permission: { userId: employeeId, permission } },
          create: { userId: employeeId, permission, granted },
          update: { granted },
        }),
      ),
    );

    return this.getEffectivePermissions(employeeId);
  }

  // ─── Helpers privés ──────────────────────────────────────────────────────────

  private async assertUserLimitNotReached(companyId: string) {
    const subscription = await this.prisma.subscription.findFirst({
      where: { companyId, status: 'active' },
      orderBy: { startDate: 'desc' },
    });

    if (!subscription) {
      throw new ForbiddenException('Aucun abonnement actif. Veuillez renouveler votre abonnement.');
    }

    const limits = getSubscriptionPlanLimits(subscription.plan as any);

    if (!limits.allowEmployees) {
      throw new ForbiddenException(
        `Votre abonnement "${subscription.plan}" ne permet pas d'ajouter des employés. ` +
        `Passez au plan Business pour gérer une équipe.`,
      );
    }

    const currentCount = await this.prisma.user.count({ where: { companyId } });

    if (currentCount >= limits.maxUsers) {
      throw new ForbiddenException(
        `Votre abonnement "${subscription.plan}" est limité à ${limits.maxUsers} utilisateur(s). ` +
        `Passez à un plan supérieur pour ajouter des collaborateurs.`,
      );
    }
  }
}

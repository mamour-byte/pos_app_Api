import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../../prisma/prisma.service';
import { PERMISSIONS_KEY } from '../decorators/require-permission.decorator';
import { ROLE_DEFAULT_PERMISSIONS, Permission } from '../permissions';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required || required.length === 0) return true;

    const { user } = context.switchToHttp().getRequest();
    if (!user) throw new ForbiddenException('Non authentifié');

    // L'admin a toujours accès à tout
    if (user.role === 'admin') return true;

    // Charger les overrides de permissions de cet utilisateur
    const overrides = await this.prisma.userPermission.findMany({
      where: { userId: user.userId },
    });

    const overrideMap = new Map(overrides.map((o) => [o.permission, o.granted]));
    const defaults = ROLE_DEFAULT_PERMISSIONS[user.role] ?? [];

    const hasAll = required.every((perm) => {
      if (overrideMap.has(perm)) return overrideMap.get(perm);
      return defaults.includes(perm);
    });

    if (!hasAll) {
      throw new ForbiddenException("Vous n'avez pas les permissions nécessaires.");
    }

    return true;
  }
}

import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  // Créer un nouvel utilisateur
  async createUser(data: { email: string; password: string; name: string }) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: data.email },
    });

    if (existingUser) {
      throw new BadRequestException('Email déjà utilisé');
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);

    // ⚠️ À adapter si l'utilisateur doit créer une Company à l'inscription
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
        users: true,
      },
    });

    return company.users[0]; // retourne l'utilisateur créé
  }

  // Trouver un utilisateur par email (utilisé dans AuthService)
  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        password: true,
        name: true,
        role: true,
        companyId: true, 
      },
    });
  }


  async findById(id: string) {
  return this.prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      companyId: true,
      company: {
        select: {
          id: true,
          name: true,
          address: true,
        },
      },
    },
  });
}




  // Mettre à jour un utilisateur
  async updateUser(id: string, data: Partial<{ email: string; name: string; password: string }>) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    return this.prisma.user.update({
      where: { id },
      data,
    });
  }

}

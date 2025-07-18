import { Injectable, UnauthorizedException, NotFoundException , BadRequestException} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../user/user.service';
import * as bcrypt from 'bcrypt';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { UpdateUserDto } from './dto/update.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { Decimal } from '@prisma/client/runtime/library';



@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    
  ) {}

  getPlanAmount(plan: 'monthly' | 'quarterly' | 'yearly'): number {
    switch (plan) {
      case 'monthly':
        return 500;
      case 'quarterly':
        return 1300;
      case 'yearly':
        return 5000;
      default:
        throw new Error('Type de plan non valide');
    }
  }

  // Connexion
  async login(data: LoginDto) {
    const user = await this.usersService.findByEmail(data.email);
    const isPasswordValid = user && await bcrypt.compare(data.password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Identifiants invalides');
    }


    const payload = {
      sub: user.id,
      email: user.email,
      companyId: user.companyId, 
    };

    return {
      access_token: this.jwtService.sign(payload),
      user,
    };
  }

  async register(data: RegisterDto) {
    if (!data.acceptedTerms) {
      throw new BadRequestException('Les conditions doivent être acceptées.');
    }

    // Vérifier si l’utilisateur existe déjà
    const existingUser = await this.usersService.findByEmail(data.email);
    if (existingUser) {
      throw new BadRequestException('Email déjà utilisé.');
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);

    // Créer l’entreprise avec l’utilisateur admin attaché
    const company = await this.prisma.company.create({
      data: {
        name: data.companyName,
        email: data.companyEmail,
        address: data.companyAddress,
        phone: data.companyPhone,
        users: {
          create: {
            email: data.email,
            name: data.name,
            password: hashedPassword,
            role: 'user',
          },
        },
      },
      include: {
        users: {
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            companyId: true,
          },
        },
      },
    });

    const user = company.users[0];

    // ✅ Création automatique d’une souscription gratuite d’essai
    const now = new Date();
    const trialEndDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 jours
    const plan = 'monthly'; // Plan par défaut pour l’essai

    await this.prisma.subscription.create({
      data: {
        userId: user.id,
        companyId: user.companyId,
        plan: plan,
        amount: new Decimal(this.getPlanAmount(plan)),
        status: 'active',
        startDate: now,
        endDate: trialEndDate,
        gracePeriodDays: 3,
      },
    });

    // ✉️ Envoie du mail de bienvenue
    // await this.emailService.sendWelcomeEmail(user.email, user.name);

    const payload = {
      sub: user.id,
      email: user.email,
      companyId: user.companyId,
    };

    return {
      access_token: this.jwtService.sign(payload),
      user,
    };
  }



  // Mise à jour des infos utilisateur
  async updateUser(userId: string, data: UpdateUserDto) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    if (data.password) {
      data.password = await bcrypt.hash(data.password, 10);
    }

    return this.usersService.updateUser(userId, data);
  }

  // auth.service.ts
  async getProfile(userId: string) {
    return this.usersService.findById(userId);
  }

}

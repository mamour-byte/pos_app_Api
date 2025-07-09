import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Injectable()
export class CompanyService {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: CreateCompanyDto) {
    return this.prisma.company.create({
      data,
    });
  }

  async update(id: string, data: UpdateCompanyDto) {
    const company = await this.prisma.company.findUnique({ where: { id } });

    if (!company) {
      throw new NotFoundException('Entreprise non trouvée');
    }

    return this.prisma.company.update({
      where: { id },
      data,
    });
  }

  async findByUserId(userId: string) {
    const userWithCompany = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { company: true },
    });

    if (!userWithCompany || !userWithCompany.company) {
      throw new NotFoundException("Aucune entreprise trouvée pour cet utilisateur");
    }

    return userWithCompany.company;
  }

  async updateByUserId(userId: string, data: UpdateCompanyDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { company: true },
    });

    if (!user?.company) {
      throw new NotFoundException("Entreprise introuvable");
    }

    return this.prisma.company.update({
      where: { id: user.company.id },
      data,
    });
  }



}

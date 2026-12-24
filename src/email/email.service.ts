import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import * as nodemailer from 'nodemailer';
import { welcomeTemplate } from './template/welcome.template';

@Injectable()
export class EmailService implements OnModuleInit {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter;

  onModuleInit() {
    this.transporter = createTransport({
      host: process.env.SMTP_HOST || 'smtp.icloud.com',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    void this.verifyConnection();
  }

  private async verifyConnection() {
    try {
      await this.transporter.verify();
      this.logger.log('Connexion SMTP etablie');
    } catch (error) {
      this.logger.warn(`Connexion SMTP indisponible: ${error?.message ?? 'unknown error'}`);
    }
  }

  async sendWelcomeEmail(to: string, name: string) {
    if (!to || !name) {
      throw new Error('Email et nom requis');
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(to)) {
      throw new Error('Format email invalide');
    }

    try {
      const html = welcomeTemplate(name, process.env.APP_URL || 'https://tonsite.com');

      const info = await this.transporter.sendMail({
        from: `"MonApp" <${process.env.SMTP_USER}>`,
        to,
        subject: 'Bienvenue sur MonApp',
        html,
      });

      this.logger.log(`Email envoye: ${info.messageId}`);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      this.logger.error(`Erreur envoi email: ${error?.message ?? 'unknown error'}`);
      throw new Error("Impossible d'envoyer l'email");
    }
  }

  async sendEmail(to: string, subject: string, html: string) {
    try {
      const info = await this.transporter.sendMail({
        from: `"MonApp" <${process.env.SMTP_USER}>`,
        to,
        subject,
        html,
      });

      this.logger.log(`Email envoye: ${info.messageId}`);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      this.logger.error(`Erreur envoi email: ${error?.message ?? 'unknown error'}`);
      throw new Error("Impossible d'envoyer l'email");
    }
  }
}

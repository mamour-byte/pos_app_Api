// src/email/email.service.ts
import { Injectable, OnModuleInit } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { welcomeTemplate } from './template/welcome.template';
import { createTransport } from 'nodemailer';

@Injectable()
export class EmailService implements OnModuleInit {
  private transporter: nodemailer.Transporter;

  onModuleInit() {
    this.transporter = createTransport({
      host: process.env.SMTP_HOST || 'smtp.icloud.com',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_SECURE === 'false',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    // Vérifier la connexion au démarrage
    this.verifyConnection();
  }

  private async verifyConnection() {
    try {
      await this.transporter.verify();
      console.log('✅ Connexion SMTP établie');
    } catch (error) {
      console.error('❌ Erreur connexion SMTP:', error);
    }
  }

  async sendWelcomeEmail(to: string, name: string) {
    // Validation des paramètres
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
        subject: 'Bienvenue sur MonApp 🎉',
        html,
      });
      
      console.log('📧 E-mail envoyé : %s', info.messageId);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      console.error('❌ Erreur envoi email:', error);
      throw new Error('Impossible d\'envoyer l\'email');
    }
  }

  // Méthode générique pour envoyer d'autres types d'emails
  async sendEmail(to: string, subject: string, html: string) {
    try {
      const info = await this.transporter.sendMail({
        from: `"MonApp" <${process.env.SMTP_USER}>`,
        to,
        subject,
        html,
      });
      
      console.log('📧 E-mail envoyé : %s', info.messageId);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      console.error('❌ Erreur envoi email:', error);
      throw new Error('Impossible d\'envoyer l\'email');
    }
  }
}
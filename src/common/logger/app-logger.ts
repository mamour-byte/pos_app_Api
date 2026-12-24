import { Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

export class AppLogger {
  private static instance: Logger;

  static getLogger(context?: string): Logger {
    if (!this.instance) {
      this.instance = new Logger(context || 'App');
    }
    return this.instance;
  }

  static log(message: string, context?: string): void {
    const logger = new Logger(context || 'App');
    logger.log(message);
  }

  static error(message: string, trace?: string, context?: string): void {
    const logger = new Logger(context || 'App');
    logger.error(message, trace);
  }

  static warn(message: string, context?: string): void {
    const logger = new Logger(context || 'App');
    logger.warn(message);
  }

  static debug(message: string, context?: string): void {
    const logger = new Logger(context || 'App');
    logger.debug(message);
  }

  static verbose(message: string, context?: string): void {
    const logger = new Logger(context || 'App');
    logger.verbose(message);
  }
}

import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { RedisService } from './redis/redis.service';

import * as cookieParser from 'cookie-parser';

function redisRateLimit(
  redis: RedisService,
  opts: { key: string; max: number; windowSec: number; message: string; exposeRetryAfter?: boolean },
) {
  return async (req: any, res: any, next: any) => {
    try {
      const ip = String(req.ip ?? req.connection?.remoteAddress ?? 'unknown').replace(/^::ffff:/, '');
      const redisKey = `rl:${opts.key}:${ip}`;
      const count = await redis.increment(redisKey, opts.windowSec);

      if (count > opts.max) {
        const retryAfter = await redis.ttl(redisKey);
        res.set('Retry-After', String(retryAfter));
        const body: Record<string, unknown> = { statusCode: 429, message: opts.message };
        if (opts.exposeRetryAfter) body.retryAfter = retryAfter > 0 ? retryAfter : opts.windowSec;
        return res.status(429).json(body);
      }
    } catch (error) {
      Logger.warn(
        `Rate limit skipped because Redis is unavailable: ${error?.message ?? 'unknown error'}`,
        'RateLimit',
      );
    }

    next();
  };
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: ['log', 'error', 'warn', 'debug', 'verbose'],
  });

  const config = app.get(ConfigService);
  const redis = app.get(RedisService);
  const port = config.get<number>('PORT') ?? 3000;

  app
    .getHttpAdapter()
    .getInstance()
    .set('trust proxy', config.get<string>('TRUST_PROXY') === 'true' ? 1 : false);

  app.use(helmet());
  const isProduction = config.get<string>('NODE_ENV') === 'production';
  const allowedOrigins = config.get<string>('ALLOWED_ORIGINS');

  if (isProduction && !allowedOrigins) {
    throw new Error('ALLOWED_ORIGINS environment variable is required in production');
  }

  app.enableCors({
    origin: allowedOrigins?.split(',') ?? ['http://localhost:3000'],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  app.use(
    '/auth/phone/otp/request',
    redisRateLimit(redis, {
      key: 'otp',
      max: 5,
      windowSec: 300,
      message: 'Too many attempts',
      exposeRetryAfter: true,
    }),
  );
  app.use(
    '/auth/phone/login',
    redisRateLimit(redis, {
      key: 'login',
      max: 10,
      windowSec: 900,
      message: 'Trop de tentatives de connexion',
      exposeRetryAfter: true,
    }),
  );
  app.use(
    '/auth/phone/register',
    redisRateLimit(redis, {
      key: 'register',
      max: 5,
      windowSec: 3600,
      message: "Trop de tentatives d'inscription",
      exposeRetryAfter: true,
    }),
  );
  app.use(
    redisRateLimit(redis, {
      key: 'global',
      max: 300,
      windowSec: 60,
      message: 'Too many requests, please try again later',
    }),
  );

  app.use(cookieParser());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor());

  if (config.get<string>('NODE_ENV') !== 'production' || config.get<string>('ENABLE_SWAGGER') === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('POS API')
      .setDescription('Backend API pour application mobile Point of Sale')
      .setVersion('1.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'JWT')
      .addTag('auth', 'Authentification & gestion de session')
      .addTag('users', 'Gestion des utilisateurs et employes')
      .addTag('company', "Gestion de l'entreprise")
      .addTag('branches', 'Gestion des boutiques')
      .addTag('products', 'Catalogue produits & stocks')
      .addTag('sales', 'Ventes & synchronisation offline')
      .addTag('cash-sessions', 'Sessions de caisse')
      .addTag('subscription', 'Abonnements')
      .addTag('payments', 'Paiements')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
    Logger.log(`Swagger docs at http://localhost:${port}/api/docs`, 'Bootstrap');
  }

  await app.listen(port, '0.0.0.0');
  Logger.log(`Server running on http://localhost:${port}`, 'Bootstrap');
}

bootstrap();

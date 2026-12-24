import { Injectable, OnModuleDestroy, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis;
  private isConnected = false;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    this.client = new Redis({
      host: this.config.get<string>('REDIS_HOST', 'localhost'),
      port: this.config.get<number>('REDIS_PORT', 6379),
      password: this.config.get<string>('REDIS_PASSWORD') || undefined,
      db: this.config.get<number>('REDIS_DB', 0),
      connectTimeout: 3000,
      commandTimeout: 2000,
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => (times > 2 ? null : 500),
    });

    this.client.on('connect', () => {
      this.isConnected = true;
      this.logger.log('Redis connecté');
    });
    this.client.on('error', (err) => {
      this.isConnected = false;
      this.logger.error(`Redis erreur: ${err.message}`);
    });
    this.client.on('close', () => {
      this.isConnected = false;
    });

    // Tenter la connexion au démarrage sans bloquer si Redis est absent
    try {
      await this.client.ping();
      this.isConnected = true;
    } catch {
      this.logger.warn('Redis indisponible au démarrage — fonctionnement sans cache/rate-limit');
    }
  }

  async onModuleDestroy() {
    await this.client.quit().catch(() => {});
  }

  // --- Primitives (toutes protégées contre les erreurs Redis) ---

  async mget<T>(keys: string[]): Promise<(T | null)[]> {
    if (keys.length === 0) return [];
    try {
      const values = await this.client.mget(...keys);
      return values.map((v) => {
        if (!v) return null;
        try { return JSON.parse(v) as T; } catch { return v as unknown as T; }
      });
    } catch { return keys.map(() => null); }
  }

  async delPattern(pattern: string): Promise<void> {
    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await this.client.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = nextCursor;
        if (keys.length > 0) await this.client.del(...keys);
      } while (cursor !== '0');
    } catch { /* ignore */ }
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const value = await this.client.get(key);
      if (!value) return null;
      try { return JSON.parse(value) as T; } catch { return value as unknown as T; }
    } catch { return null; }
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    try {
      const serialized = JSON.stringify(value);
      if (ttlSeconds) {
        await this.client.set(key, serialized, 'EX', ttlSeconds);
      } else {
        await this.client.set(key, serialized);
      }
    } catch { /* ignore */ }
  }

  async del(key: string): Promise<void> {
    try { await this.client.del(key); } catch { /* ignore */ }
  }

  async exists(key: string): Promise<boolean> {
    try { return (await this.client.exists(key)) === 1; } catch { return false; }
  }

  // --- Rate limiting helpers ---

  async increment(key: string, ttlSeconds: number): Promise<number> {
    const count = await this.client.incr(key);
    // Une clé créée par une ancienne version (ou dont l'EXPIRE a échoué) peut
    // exister sans TTL : son compteur ne se remet jamais à zéro et bloque l'IP
    // en 429 en permanence. On remet donc un TTL dès qu'il manque.
    if (count === 1 || (await this.client.ttl(key)) < 0) {
      await this.client.expire(key, ttlSeconds);
    }
    return count;
  }

  async ttl(key: string): Promise<number> {
    try { return await this.client.ttl(key); } catch { return 0; }
  }
}

import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService
  extends Redis
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RedisService.name);
  private readonly target: string;
  private opened = false;

  constructor(configService: ConfigService) {
    const url = configService.getOrThrow<string>('REDIS_URL');
    super(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    this.target = redisTarget(url);
    this.on('error', (error: Error) => {
      if (!this.opened) {
        return;
      }
      this.logger.error(`Redis error (${this.target}): ${error.message}`);
    });
  }

  async onModuleInit() {
    try {
      await this.connect();
      await this.ping();
    } catch (error) {
      this.logger.error(`Redis connection failed (${this.target})`);
      throw error;
    }
    this.opened = true;
    this.logger.log(`Redis connected (${this.target})`);
  }

  async onModuleDestroy() {
    if (!this.opened) {
      return;
    }
    try {
      await this.quit();
    } catch {
      this.disconnect();
    }
    this.logger.log(`Redis disconnected (${this.target})`);
  }
}

function redisTarget(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    const db = url.pathname.replace(/^\//, '');
    const port = url.port || '6379';
    return db ? `${url.hostname}:${port}/${db}` : `${url.hostname}:${port}`;
  } catch {
    return 'redis';
  }
}

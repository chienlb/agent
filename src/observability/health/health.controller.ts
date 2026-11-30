import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';

@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: HealthIndicatorService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @SkipThrottle()
  @Get('health')
  @HealthCheck()
  healthCheck() {
    return this.health.check([() => this.indicators.check('process').up()]);
  }

  @Public()
  @SkipThrottle()
  @Get('ready')
  @HealthCheck()
  readinessCheck() {
    return this.health.check([
      () =>
        this.indicators
          .check('database')
          .attempt(async () => this.prisma.$queryRaw`SELECT 1`),
      () =>
        this.indicators.check('redis').attempt(async () => this.redis.ping()),
    ]);
  }
}

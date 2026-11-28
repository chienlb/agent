import { Module } from '@nestjs/common';
import { AuthenticationModule, type Duration } from '@nestjs/authentication';
import { RedisModule } from '../../infrastructure/redis/redis.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { RedisRefreshTokenStore } from './redis-refresh-token.store.js';

@Module({
  imports: [
    AuthenticationModule.forRoot({
      accessToken: {
        key: process.env.JWT_SECRET ?? '',
        ttl: accessTokenTtl(),
      },
    }),
    UsersModule,
    RedisModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuth, RedisRefreshTokenStore],
})
export class AuthModule {}

function accessTokenTtl(): Duration {
  const value = process.env.JWT_EXPIRES_IN ?? '15m';
  return /^\d+(ms|s|m|h|d|w)$/.test(value) ? (value as Duration) : '15m';
}

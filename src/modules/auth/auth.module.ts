import { Module } from '@nestjs/common';
import { AuthenticationModule, type Duration } from '@nestjs/authentication';
import { ConfigModule } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { RedisModule } from '../../infrastructure/redis/redis.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import {
  GithubOAuthCallbackGuard,
  GithubOAuthStartGuard,
  GoogleOAuthCallbackGuard,
  GoogleOAuthStartGuard,
} from './oauth.guards.js';
import { GithubStrategy } from './github.strategy.js';
import { GoogleStrategy } from './google.strategy.js';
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
    ConfigModule,
    PassportModule.register({ session: false }),
    UsersModule,
    RedisModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuth,
    RedisRefreshTokenStore,
    GoogleOAuthStartGuard,
    GoogleOAuthCallbackGuard,
    GithubOAuthStartGuard,
    GithubOAuthCallbackGuard,
    GithubStrategy,
    GoogleStrategy,
  ],
})
export class AuthModule {}

function accessTokenTtl(): Duration {
  const value = process.env.JWT_EXPIRES_IN ?? '15m';
  return /^\d+(ms|s|m|h|d|w)$/.test(value) ? (value as Duration) : '15m';
}

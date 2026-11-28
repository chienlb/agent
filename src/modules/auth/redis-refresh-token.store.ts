import { Injectable } from '@nestjs/common';
import { AuthenticationStorage } from '@nestjs/authentication';
import type { RefreshTokenRecord, RefreshTokenStore } from '@nestjs/authentication';
import { RedisService } from '../../infrastructure/redis/redis.service.js';

const markUsedScript = `
if redis.call('EXISTS', KEYS[1]) == 0 then
  return 0
end
local used = redis.call('HGET', KEYS[1], 'usedAt')
if used and used ~= '' then
  return 0
end
redis.call('HSET', KEYS[1], 'usedAt', ARGV[1])
return 1
`;

@Injectable()
export class RedisRefreshTokenStore implements RefreshTokenStore {
  constructor(
    private readonly redis: RedisService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const fields = await this.redis.hgetall(this.tokenKey(id));
    if (!fields.id) {
      return undefined;
    }
    const record: RefreshTokenRecord = {
      id: fields.id,
      familyId: fields.familyId,
      userId: fields.userId,
      createdAt: new Date(fields.createdAt),
      expiresAt: new Date(fields.expiresAt),
      familyExpiresAt: new Date(fields.familyExpiresAt),
    };
    if (fields.usedAt) {
      record.usedAt = new Date(fields.usedAt);
    }
    if (fields.claims) {
      record.claims = JSON.parse(fields.claims) as Record<string, unknown>;
    }
    return record;
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    const key = this.tokenKey(record.id);
    const fields: Record<string, string> = {
      id: record.id,
      familyId: record.familyId,
      userId: record.userId,
      createdAt: record.createdAt.toISOString(),
      expiresAt: record.expiresAt.toISOString(),
      familyExpiresAt: record.familyExpiresAt.toISOString(),
    };
    if (record.usedAt) {
      fields.usedAt = record.usedAt.toISOString();
    }
    if (record.claims) {
      fields.claims = JSON.stringify(record.claims);
    }
    const expireAt = unixSeconds(record.familyExpiresAt);
    await this.redis.hset(key, fields);
    await this.redis.expireat(key, expireAt);
    await this.redis.set(this.familyExpiryKey(record.familyId), String(expireAt), 'EXAT', expireAt);
    const userKey = this.userKey(record.userId);
    await this.redis.sadd(userKey, record.familyId);
    const currentTtl = await this.redis.ttl(userKey);
    const seconds = Math.max(1, expireAt - Math.floor(Date.now() / 1000));
    if (currentTtl < seconds) {
      await this.redis.expire(userKey, seconds);
    }
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const marked = await this.redis.eval(
      markUsedScript,
      1,
      this.tokenKey(id),
      at.toISOString(),
    );
    return Number(marked) === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    const expiry = await this.redis.get(this.familyExpiryKey(familyId));
    const expireAt = expiry
      ? Number(expiry)
      : Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    await this.redis.set(this.familyRevokedKey(familyId), '1', 'EXAT', expireAt);
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    return (await this.redis.exists(this.familyRevokedKey(familyId))) === 1;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const families = await this.redis.smembers(this.userKey(userId));
    await Promise.all(
      families.map((familyId) => this.revokeRefreshTokenFamily(familyId)),
    );
  }

  private tokenKey(id: string): string {
    return `auth:rt:${id}`;
  }

  private familyRevokedKey(familyId: string): string {
    return `auth:rt:family:${familyId}`;
  }

  private familyExpiryKey(familyId: string): string {
    return `auth:rt:family-exp:${familyId}`;
  }

  private userKey(userId: string): string {
    return `auth:rt:user:${userId}`;
  }
}

function unixSeconds(date: Date): number {
  return Math.max(1, Math.floor(date.getTime() / 1000));
}

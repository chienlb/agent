import { Controller, Get, INestApplication, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { z } from 'zod';
import { RateLimitModule } from './rate-limit.module.js';
import { rateLimitTracker } from './rate-limit.tracker.js';

@Controller('probe')
class ProbeController {
  @Get()
  ok() {
    return { ok: true };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: z.object({
        THROTTLE_LIMIT: z.coerce.number().int().positive().default(2),
      }),
    }),
    RateLimitModule,
  ],
  controllers: [ProbeController],
})
class ProbeModule {}

describe('rateLimitTracker', () => {
  it('counts a signed-in user separately from their IP', () => {
    expect(
      rateLimitTracker({ user: { id: 'user-1' }, ip: '1.1.1.1' }, {} as never),
    ).toBe('user:user-1');
    expect(rateLimitTracker({ ip: '1.1.1.1' }, {} as never)).toBe('ip:1.1.1.1');
  });
});

describe('RateLimitModule', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ProbeModule],
    })
      .overrideProvider(ConfigService)
      .useValue({ getOrThrow: () => 2 })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 429 with Retry-After once the limit is spent', async () => {
    const server = app.getHttpServer();
    await request(server).get('/probe').expect(200);
    await request(server).get('/probe').expect(200);

    const blocked = await request(server).get('/probe').expect(429);

    expect(blocked.headers['retry-after']).toBe('60');
  });
});

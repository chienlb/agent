import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/infrastructure/database/prisma.service.js';
import { RedisService } from './../src/infrastructure/redis/redis.service.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: async () => undefined,
        $disconnect: async () => undefined,
      })
      .overrideProvider(RedisService)
      .useValue({
        connect: async () => undefined,
        quit: async () => undefined,
      })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', async () => {
    const response = await request(app.getHttpServer()).get('/').expect(200);

    expect(response.body).toMatchObject({
      success: true,
      data: 'Hello World!',
      meta: {
        geoip: {
          ip: '127.0.0.1',
          country: null,
          region: null,
          city: null,
          timezone: null,
          latitude: null,
          longitude: null,
        },
      },
    });
  });

  it('GET /missing returns the error envelope', async () => {
    const response = await request(app.getHttpServer())
      .get('/missing')
      .expect(404);

    expect(response.body).toMatchObject({
      success: false,
      statusCode: 404,
      meta: { geoip: { ip: '127.0.0.1', country: null } },
    });
    expect(typeof response.body.message).toBe('string');
  });

  afterEach(async () => {
    await app.close();
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { configureApp } from './../src/configure-app.js';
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
    configureApp(app, ['http://localhost:5173']);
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

  it('allows only the configured browser origin', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/')
      .set('Origin', 'http://localhost:5173')
      .expect(200);
    const blocked = await request(app.getHttpServer())
      .get('/')
      .set('Origin', 'https://evil.example')
      .expect(200);

    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['x-powered-by']).toBeUndefined();
  });

  it('logs GET / in the language of Accept-Language', async () => {
    const messages: string[] = [];
    const spy = vi.spyOn(Logger.prototype, 'log').mockImplementation((message) => {
      messages.push(String(message));
    });

    await request(app.getHttpServer())
      .get('/')
      .set('Accept-Language', 'vi')
      .expect(200);

    expect(
      messages.some((message) =>
        /^Yêu cầu hoàn tất: GET \/ 200 \(\d+ms\)$/.test(message),
      ),
    ).toBe(true);
    spy.mockRestore();
  });

  it('GET /workspaces without a token is unauthorized', async () => {
    const response = await request(app.getHttpServer())
      .get('/workspaces')
      .expect(401);

    expect(response.body).toMatchObject({
      success: false,
      statusCode: 401,
    });
  });

  it('GET /workspaces/:id/conversations without a token is unauthorized', async () => {
    const response = await request(app.getHttpServer())
      .get('/workspaces/11111111-1111-4111-8111-111111111111/conversations')
      .expect(401);

    expect(response.body).toMatchObject({
      success: false,
      statusCode: 401,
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

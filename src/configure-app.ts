import type { INestApplication } from '@nestjs/common';

const methods = ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'];

export function configureApp(
  app: INestApplication,
  origins: readonly string[],
): void {
  app.useSecurityHeaders({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
  app.enableCors({
    origin: [...origins],
    methods,
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Retry-After'],
  });
}

import { Logger, NotFoundException, type ArgumentsHost } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { GeoIpService } from '../../security/network/geoip.service.js';
import { HttpExceptionFilter } from './http-exception.filter.js';

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter(new GeoIpService());

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('keeps the status and message of an HttpException', () => {
    const captured = capture(filter, new NotFoundException('Workspace not found'));
    expect(captured.statusCode).toBe(404);
    expect(captured.body).toMatchObject({
      success: false,
      statusCode: 404,
      message: 'Workspace not found',
    });
  });

  it('answers 409 when a unique email is already registered', () => {
    const captured = capture(
      filter,
      known('P2002', { modelName: 'User', target: ['email'] }),
    );
    expect(captured.statusCode).toBe(409);
    expect(captured.body).toMatchObject({ message: 'Email already registered' });
  });

  it('answers 404 when a conversation points at a missing workspace', () => {
    const captured = capture(
      filter,
      known('P2003', {
        modelName: 'Conversation',
        constraint: 'Conversation_workspaceId_fkey',
      }),
    );
    expect(captured.statusCode).toBe(404);
    expect(captured.body).toMatchObject({ message: 'Workspace not found' });
  });

  it('answers 503 without the database destination when the database is down', () => {
    const captured = capture(
      filter,
      new Prisma.PrismaClientInitializationError(
        'Can\'t reach database server at db.internal:5432',
        'test',
        'P1001',
      ),
    );
    expect(captured.statusCode).toBe(503);
    expect(captured.body).toMatchObject({ message: 'Database unavailable' });
    expect(JSON.stringify(captured.body)).not.toContain('db.internal');
  });

  it('answers 500 for an unexpected error', () => {
    const captured = capture(filter, new Error('boom'));
    expect(captured.statusCode).toBe(500);
    expect(captured.body).toMatchObject({ message: 'Internal server error' });
  });
});

function known(code: string, meta: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('constraint failed', {
    code,
    clientVersion: 'test',
    meta,
  });
}

function capture(filter: HttpExceptionFilter, exception: unknown) {
  const captured: { statusCode?: number; body?: unknown } = {};
  filter.catch(exception, host(captured));
  return captured;
}

function host(captured: { statusCode?: number; body?: unknown }): ArgumentsHost {
  return {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => ({ ip: '127.0.0.1' }),
      getResponse: () => ({
        headersSent: false,
        status(statusCode: number) {
          captured.statusCode = statusCode;
          return this;
        },
        json(body: unknown) {
          captured.body = body;
        },
      }),
    }),
  } as ArgumentsHost;
}

import { HttpException, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { normalizeApiError } from './normalize-api-error.js';

describe('normalizeApiError', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('leaves an HttpException unchanged', () => {
    const error = new NotFoundException('Workspace not found');
    expect(normalizeApiError(error)).toBe(error);
  });

  it('turns a duplicate email into a 409', () => {
    const error = normalizeApiError(
      new Prisma.PrismaClientKnownRequestError('constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { modelName: 'User', target: ['email'] },
      }),
    );
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(409);
    expect((error as HttpException).message).toBe('Email already registered');
  });

  it('leaves an unexpected error for the global filter to log', () => {
    const error = new Error('boom');
    expect(normalizeApiError(error)).toBe(error);
  });
});

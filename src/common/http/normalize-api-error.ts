import { HttpException, Logger } from '@nestjs/common';
import { mapPrismaError } from '../filters/prisma-error.js';

const logger = new Logger('Api');

export function normalizeApiError(error: unknown): unknown {
  if (error instanceof HttpException) {
    return error;
  }

  const mapped = mapPrismaError(error);
  if (!mapped) {
    return error;
  }

  if (mapped.log) {
    logger.error(`Database request failed (${mapped.code})`);
  }

  return new HttpException(mapped.message, mapped.statusCode);
}

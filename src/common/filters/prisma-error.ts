import { HttpStatus } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';

export type MappedPrismaError = {
  statusCode: number;
  message: string;
  code: string;
  log: boolean;
};

const unavailableCodes = new Set(['P1001', 'P1002', 'P1008', 'P1017']);

export function mapPrismaError(error: unknown): MappedPrismaError | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return mapKnownRequest(error);
  }
  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientUnknownRequestError
  ) {
    return unavailable(error instanceof Prisma.PrismaClientInitializationError ? error.errorCode : undefined);
  }
  return null;
}

function mapKnownRequest(
  error: Prisma.PrismaClientKnownRequestError,
): MappedPrismaError | null {
  if (unavailableCodes.has(error.code)) {
    return unavailable(error.code);
  }
  if (error.code === 'P2002') {
    return conflict(error);
  }
  if (error.code === 'P2003') {
    return foreignKey(error);
  }
  if (error.code === 'P2025') {
    return missing(error);
  }
  if (error.code === 'P2000' || error.code === 'P2011') {
    return {
      statusCode: HttpStatus.BAD_REQUEST,
      message: error.code === 'P2000' ? 'Value is too long' : 'Missing required value',
      code: error.code,
      log: false,
    };
  }
  return null;
}

function conflict(error: Prisma.PrismaClientKnownRequestError): MappedPrismaError {
  const target = fields(error.meta?.target);
  const message = target.includes('email')
    ? 'Email already registered'
    : 'Already exists';
  return {
    statusCode: HttpStatus.CONFLICT,
    message,
    code: error.code,
    log: false,
  };
}

function foreignKey(error: Prisma.PrismaClientKnownRequestError): MappedPrismaError {
  const model = text(error.meta?.modelName);
  const constraint = [error.meta?.field_name, error.meta?.constraint].filter(
    (value) => typeof value === 'string',
  ).join(' ');

  let message = 'Related record not found';
  let statusCode: number = HttpStatus.NOT_FOUND;
  if (model === 'Conversation' && /workspace/i.test(constraint)) {
    message = 'Workspace not found';
  } else if (model === 'Message' && /conversation/i.test(constraint)) {
    message = 'Conversation not found';
  } else if (model === 'Workspace' && /owner|user/i.test(constraint)) {
    statusCode = HttpStatus.UNAUTHORIZED;
    message = 'Unauthorized';
  }

  return { statusCode, message, code: error.code, log: false };
}

function missing(error: Prisma.PrismaClientKnownRequestError): MappedPrismaError {
  const model = text(error.meta?.modelName);
  const messages: Record<string, string> = {
    User: 'User not found',
    Workspace: 'Workspace not found',
    Conversation: 'Conversation not found',
    Message: 'Message not found',
    File: 'File not found',
  };
  return {
    statusCode: HttpStatus.NOT_FOUND,
    message: messages[model] ?? 'Record not found',
    code: error.code,
    log: false,
  };
}

function unavailable(code: string | undefined): MappedPrismaError {
  return {
    statusCode: HttpStatus.SERVICE_UNAVAILABLE,
    message: 'Database unavailable',
    code: code && code.length > 0 ? code : 'unavailable',
    log: true,
  };
}

function fields(target: unknown): string[] {
  if (Array.isArray(target)) {
    return target.filter((value) => typeof value === 'string');
  }
  if (typeof target === 'string') {
    return [target];
  }
  return [];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

import type { Request } from 'express';

export function clientIp(request: Request): string {
  const raw = request.ip || request.socket?.remoteAddress || '';
  return raw.startsWith('::ffff:') ? raw.slice('::ffff:'.length) : raw;
}

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, Observable } from 'rxjs';
import type { Request, Response } from 'express';
import { GeoIpService } from '../../security/network/geoip.service.js';
import { clientIp } from '../http/client-ip.js';
import type { ApiSuccess } from '../http/api-response.js';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(
    private readonly geoip: GeoIpService,
    private readonly reflector: Reflector,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiSuccess<unknown> | unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const geoip = this.geoip.locate(clientIp(request));
    const statusCode = this.reflector.getAllAndOverride<number | undefined>(
      '__httpCode__',
      [context.getHandler(), context.getClass()],
    );

    return next.handle().pipe(
      map((data: unknown) => {
        if (
          statusCode === 204 ||
          response.statusCode === 204 ||
          isStream(data)
        ) {
          return data;
        }
        return {
          success: true,
          data: data ?? null,
          meta: { geoip },
        };
      }),
    );
  }
}

function isStream(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    typeof (data as { pipe?: unknown }).pipe === 'function' &&
    typeof (data as { read?: unknown }).read === 'function'
  );
}

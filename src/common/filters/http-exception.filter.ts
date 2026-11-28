import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { GeoIpService } from '../../security/network/geoip.service.js';
import type { ApiError } from '../http/api-response.js';
import { clientIp } from '../http/client-ip.js';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly geoip: GeoIpService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() !== 'http') {
      return;
    }

    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    if (response.headersSent) {
      return;
    }

    const request = http.getRequest<Request>();
    const body: ApiError = {
      success: false,
      statusCode:
        exception instanceof HttpException
          ? exception.getStatus()
          : HttpStatus.INTERNAL_SERVER_ERROR,
      message:
        exception instanceof HttpException
          ? exceptionMessage(exception)
          : 'Internal server error',
      meta: { geoip: this.geoip.locate(clientIp(request)) },
    };

    if (!(exception instanceof HttpException)) {
      this.logger.error(exception);
    }

    response.status(body.statusCode).json(body);
  }
}

function exceptionMessage(exception: HttpException): string {
  const body = exception.getResponse();
  if (typeof body === 'string') {
    return body;
  }
  if (typeof body === 'object' && body && 'message' in body) {
    const message = (body as { message?: unknown }).message;
    if (Array.isArray(message)) {
      return message.map(String).join('; ');
    }
    if (typeof message === 'string') {
      return message;
    }
  }
  return exception.message;
}

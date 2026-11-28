import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { AcceptLanguageLocaleResolver, I18nService } from '@nestjs/i18n';
import type { NextFunction, Request, Response } from 'express';

const acceptLanguage = new AcceptLanguageLocaleResolver();

@Injectable()
export class RequestLogMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly i18n: I18nService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const started = Date.now();
    const locale = this.locale(req);
    res.on('finish', () => {
      const statusCode = res.statusCode;
      const failed = statusCode >= 400;
      const message = this.i18n.t(failed ? 'http.failed' : 'http.completed', {
        locale,
        args: {
          method: req.method,
          path: req.path || req.url,
          statusCode,
          durationMs: Date.now() - started,
        },
      });
      if (statusCode >= 500) {
        this.logger.error(message);
      } else if (failed) {
        this.logger.warn(message);
      } else {
        this.logger.log(message);
      }
    });
    next();
  }

  private locale(req: Request): string {
    const tags = acceptLanguage.resolve({
      headers: req.headers,
      query: {},
    });
    for (const tag of tags ?? []) {
      const matched = this.i18n.matchLocale(tag);
      if (matched) {
        return matched;
      }
    }
    return this.i18n.defaultLocale;
  }
}

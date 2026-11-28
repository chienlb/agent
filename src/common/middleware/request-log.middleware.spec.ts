import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import { AppI18nModule } from '../../i18n/i18n.module.js';
import { RequestLogMiddleware } from './request-log.middleware.js';

describe('RequestLogMiddleware', () => {
  let middleware: RequestLogMiddleware;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppI18nModule],
      providers: [RequestLogMiddleware],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    middleware = app.get(RequestLogMiddleware);
    await app.close();
  });

  function capture(language: string | undefined, statusCode: number) {
    const lines: { level: string; message: string }[] = [];
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation((message) => {
      lines.push({ level: 'log', message: String(message) });
    });
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation((message) => {
        lines.push({ level: 'warn', message: String(message) });
      });
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation((message) => {
        lines.push({ level: 'error', message: String(message) });
      });
    let finish = () => undefined;
    const req = {
      method: 'POST',
      path: '/auth/login',
      url: '/auth/login',
      headers: language ? { 'accept-language': language } : {},
    } as Request;
    const res = {
      statusCode,
      on(event: string, cb: () => void) {
        if (event === 'finish') {
          finish = cb;
        }
      },
    } as Response;
    middleware.use(req, res, (() => undefined) as NextFunction);
    finish();
    log.mockRestore();
    warn.mockRestore();
    error.mockRestore();
    return lines;
  }

  it('writes the access log in Vietnamese', () => {
    const lines = capture('vi-VN,vi;q=0.9,en;q=0.8', 201);
    expect(lines).toEqual([
      {
        level: 'log',
        message: expect.stringMatching(
          /^Yêu cầu hoàn tất: POST \/auth\/login 201 \(\d+ms\)$/,
        ),
      },
    ]);
  });

  it('prefers the language with the higher q value', () => {
    const lines = capture('en;q=0.2, vi;q=0.8', 200);
    expect(lines[0]?.message).toMatch(/^Yêu cầu hoàn tất: POST \/auth\/login 200 /);
  });

  it('falls back to English for an unsupported language', () => {
    const lines = capture('fr-FR,fr;q=0.9', 200);
    expect(lines[0]?.message).toMatch(
      /^Request completed: POST \/auth\/login 200 \(\d+ms\)$/,
    );
  });

  it('uses English when the request has no language', () => {
    const lines = capture(undefined, 200);
    expect(lines[0]?.message).toMatch(/^Request completed: /);
  });

  it('warns in the request language when the call is rejected', () => {
    const lines = capture('vi', 401);
    expect(lines).toEqual([
      {
        level: 'warn',
        message: expect.stringMatching(
          /^Yêu cầu thất bại: POST \/auth\/login 401 \(\d+ms\)$/,
        ),
      },
    ]);
  });

  it('logs server errors in the request language', () => {
    const lines = capture('en', 500);
    expect(lines[0]).toMatchObject({ level: 'error' });
    expect(lines[0]?.message).toMatch(/^Request failed: POST \/auth\/login 500 /);
  });
});

import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import type { Request, Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { firstValueFrom, isObservable, type Observable } from 'rxjs';
import {
  getFrontendUrl,
  getConfiguredOAuthSettings,
  getOAuthSettings,
  type OAuthProvider,
} from './oauth-config.js';

type OAuthRequest = Request & {
  oauthState?: string;
};

function cookieName(provider: OAuthProvider): string {
  return `trace.${provider}_state`;
}

function readCookie(
  cookieHeader: string | undefined,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  const cookie = cookieHeader
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix));
  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : null;
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function assertOAuthState(request: Request, provider: OAuthProvider): void {
  const state = request.query.state;
  const savedState = readCookie(request.headers.cookie, cookieName(provider));
  if (typeof state !== 'string' || !savedState) {
    throw new UnauthorizedException(
      `${provider} login state is missing; start login again`,
    );
  }
  if (!safeEqual(state, savedState)) {
    throw new UnauthorizedException(
      `${provider} login state does not match; start login again`,
    );
  }
}

function resolveGuardResult(
  result: boolean | Promise<boolean> | Observable<boolean>,
): Promise<boolean> {
  return isObservable(result)
    ? firstValueFrom(result)
    : Promise.resolve(result);
}

function redirectOAuthError(
  response: Response,
  provider: OAuthProvider,
  error: unknown,
  config: ConfigService,
): void {
  const settings = getOAuthSettings(provider, config);
  response.clearCookie(cookieName(provider), {
    path: new URL(settings.callbackUrl).pathname,
  });
  const status =
    error instanceof UnauthorizedException ? error.getStatus() : 500;
  const message =
    error instanceof Error ? error.message : `${provider} login failed`;
  const params = new URLSearchParams({
    [`${provider}_error`]: String(status),
    message,
  });
  response.redirect(`${getFrontendUrl(config)}?${params.toString()}`);
}

function prepareOAuthStart(
  context: ExecutionContext,
  provider: OAuthProvider,
  config: ConfigService,
): boolean {
  const request = context.switchToHttp().getRequest<OAuthRequest>();
  const response = context.switchToHttp().getResponse<Response>();
  const settings = getConfiguredOAuthSettings(provider, config);
  if (!settings) {
    throw new UnauthorizedException(`${provider} login is not configured`);
  }

  const callback = new URL(settings.callbackUrl);
  const requestOrigin = `${request.protocol}://${request.get('host')}`;
  if (requestOrigin !== callback.origin) {
    response.redirect(new URL(`/auth/${provider}`, callback).toString());
    return false;
  }

  const state = randomBytes(32).toString('hex');
  request.oauthState = state;
  response.cookie(cookieName(provider), state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: callback.protocol === 'https:',
    maxAge: 10 * 60 * 1000,
    path: callback.pathname,
  });
  return true;
}

async function authenticateOAuthCallback(
  context: ExecutionContext,
  provider: OAuthProvider,
  config: ConfigService,
  authenticate: () => boolean | Promise<boolean> | Observable<boolean>,
): Promise<boolean> {
  const request = context.switchToHttp().getRequest<Request>();
  const response = context.switchToHttp().getResponse<Response>();
  try {
    if (!getConfiguredOAuthSettings(provider, config)) {
      throw new UnauthorizedException(`${provider} login is not configured`);
    }
    assertOAuthState(request, provider);
    return await resolveGuardResult(authenticate());
  } catch (error) {
    redirectOAuthError(response, provider, error, config);
    return false;
  }
}

@Injectable()
export class GoogleOAuthStartGuard extends AuthGuard('google') {
  constructor(private readonly config: ConfigService) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!prepareOAuthStart(context, 'google', this.config)) return false;
    return resolveGuardResult(super.canActivate(context));
  }

  getAuthenticateOptions(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<OAuthRequest>();
    return { state: request.oauthState, session: false };
  }
}

@Injectable()
export class GithubOAuthStartGuard extends AuthGuard('github') {
  constructor(private readonly config: ConfigService) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!prepareOAuthStart(context, 'github', this.config)) return false;
    return resolveGuardResult(super.canActivate(context));
  }

  getAuthenticateOptions(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<OAuthRequest>();
    return { state: request.oauthState, session: false };
  }
}

@Injectable()
export class GoogleOAuthCallbackGuard extends AuthGuard('google') {
  constructor(private readonly config: ConfigService) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    return authenticateOAuthCallback(context, 'google', this.config, () =>
      super.canActivate(context),
    );
  }

  getAuthenticateOptions() {
    return { session: false };
  }
}

@Injectable()
export class GithubOAuthCallbackGuard extends AuthGuard('github') {
  constructor(private readonly config: ConfigService) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    return authenticateOAuthCallback(context, 'github', this.config, () =>
      super.canActivate(context),
    );
  }

  getAuthenticateOptions() {
    return { session: false };
  }
}

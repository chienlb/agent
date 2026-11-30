import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { CurrentUser, Public } from '@nestjs/authentication';
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  type LoginBody,
  type LogoutBody,
  type RefreshBody,
  type RegisterBody,
} from './auth.schemas.js';
import { normalizeApiError } from '../../common/http/normalize-api-error.js';
import { AuthService } from './auth.service.js';
import type { AuthUser } from './auth-user.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  @HttpCode(201)
  async register(@Body({ schema: registerSchema }) body: RegisterBody) {
    try {
      return await this.auth.register(body.email, body.password);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body({ schema: loginSchema }) body: LoginBody) {
    try {
      return await this.auth.login(body.email, body.password);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Body({ schema: logoutSchema }) body: LogoutBody) {
    try {
      await this.auth.logout(body.refreshToken);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body({ schema: refreshSchema }) body: RefreshBody) {
    try {
      return await this.auth.refresh(body.refreshToken);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Public()
  @Get('github')
  github(@Req() request: Request, @Res() response: Response) {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const callbackUrl =
      process.env.GITHUB_CALLBACK_URL ??
      'http://localhost:3001/auth/github/callback';
    if (!clientId) {
      throw new UnauthorizedException('GitHub login is not configured');
    }
    const callback = new URL(callbackUrl);
    const requestOrigin = `${request.protocol}://${request.get('host')}`;
    if (requestOrigin !== callback.origin) {
      response.redirect(new URL('/auth/github', callback).toString());
      return;
    }

    const state = randomBytes(32).toString('hex');
    response.cookie('trace.github_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: callbackUrl.startsWith('https://'),
      maxAge: 10 * 60 * 1000,
      path: callback.pathname,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      scope: 'read:user user:email',
      state,
    });
    response.redirect(`https://github.com/login/oauth/authorize?${params}`);
  }

  @Public()
  @Get('github/callback')
  async githubCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const callbackUrl =
      process.env.GITHUB_CALLBACK_URL ??
      'http://localhost:3001/auth/github/callback';
    const callbackPath = new URL(callbackUrl).pathname;
    try {
      if (!code || !state) {
        throw new UnauthorizedException('Invalid GitHub login state');
      }
      const savedState = readCookie(
        request.headers.cookie,
        'trace.github_state',
      );
      if (!savedState) {
        throw new UnauthorizedException(
          'GitHub login cookie is missing; start login again using the callback hostname',
        );
      }
      if (!safeEqual(state, savedState)) {
        throw new UnauthorizedException(
          'GitHub login state does not match; start login again',
        );
      }

      const clientId = process.env.GITHUB_CLIENT_ID;
      const clientSecret = process.env.GITHUB_CLIENT_SECRET;
      if (!clientId || !clientSecret) {
        throw new UnauthorizedException('GitHub login is not configured');
      }

      const tokenResponse = await fetch(
        'https://github.com/login/oauth/access_token',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': 'trace',
          },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            redirect_uri: callbackUrl,
          }),
        },
      );
      if (!tokenResponse.ok) {
        throw new UnauthorizedException('GitHub authorization failed');
      }
      const token = (await tokenResponse.json()) as {
        access_token?: string;
        error_description?: string;
      };
      if (!token.access_token) {
        throw new UnauthorizedException(
          token.error_description ?? 'GitHub authorization failed',
        );
      }

      const profileResponse = await fetch('https://api.github.com/user', {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token.access_token}`,
          'User-Agent': 'trace',
        },
      });
      if (!profileResponse.ok) {
        throw new UnauthorizedException('Could not read GitHub profile');
      }
      const profile = (await profileResponse.json()) as {
        id: number;
        email?: string | null;
      };

      let email = profile.email?.trim().toLowerCase() || null;
      if (!email) {
        const emailsResponse = await fetch(
          'https://api.github.com/user/emails',
          {
            headers: {
              Accept: 'application/vnd.github+json',
              Authorization: `Bearer ${token.access_token}`,
              'User-Agent': 'trace',
            },
          },
        );
        if (!emailsResponse.ok) {
          throw new UnauthorizedException('Could not read GitHub email');
        }
        const emails = (await emailsResponse.json()) as Array<{
          email: string;
          primary: boolean;
          verified: boolean;
        }>;
        email =
          emails
            .find((item) => item.primary && item.verified)
            ?.email.trim()
            .toLowerCase() ?? null;
      }
      if (!email) {
        throw new UnauthorizedException('A verified GitHub email is required');
      }

      const session = await this.auth.githubLogin(String(profile.id), email);
      response.clearCookie('trace.github_state', { path: callbackPath });
      const params = new URLSearchParams({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        expiresIn: String(session.expiresIn),
        email: session.user.email,
      });
      response.redirect(`/studio#${params.toString()}`);
    } catch (error) {
      response.clearCookie('trace.github_state', { path: callbackPath });
      const message =
        error instanceof Error ? error.message : 'GitHub login failed';
      const status = error instanceof UnauthorizedException ? 401 : 500;
      const params = new URLSearchParams({
        github_error: String(status),
        message,
      });
      response.redirect(`/studio?${params.toString()}`);
    }
  }

  @Public()
  @Get('google')
  google(@Req() request: Request, @Res() response: Response) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const callbackUrl =
      process.env.GOOGLE_CALLBACK_URL ??
      `http://localhost:${process.env.PORT ?? 3000}/auth/google/callback`;
    if (!clientId) {
      throw new UnauthorizedException('Google login is not configured');
    }

    const callback = new URL(callbackUrl);
    const requestOrigin = `${request.protocol}://${request.get('host')}`;
    if (requestOrigin !== callback.origin) {
      response.redirect(new URL('/auth/google', callback).toString());
      return;
    }

    const state = randomBytes(32).toString('hex');
    response.cookie('trace.google_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: callback.protocol === 'https:',
      maxAge: 10 * 60 * 1000,
      path: callback.pathname,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
    });
    response.redirect(
      `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    );
  }

  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const callbackUrl =
      process.env.GOOGLE_CALLBACK_URL ??
      `http://localhost:${process.env.PORT ?? 3000}/auth/google/callback`;
    const callbackPath = new URL(callbackUrl).pathname;
    try {
      if (!code || !state) {
        throw new UnauthorizedException('Invalid Google login state');
      }

      const savedState = readCookie(
        request.headers.cookie,
        'trace.google_state',
      );
      if (!savedState) {
        throw new UnauthorizedException(
          'Google login cookie is missing; start login again using the callback hostname',
        );
      }
      if (!safeEqual(state, savedState)) {
        throw new UnauthorizedException(
          'Google login state does not match; start login again',
        );
      }

      const clientId = process.env.GOOGLE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
      if (!clientId || !clientSecret) {
        throw new UnauthorizedException('Google login is not configured');
      }

      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          grant_type: 'authorization_code',
          redirect_uri: callbackUrl,
        }),
      });
      if (!tokenResponse.ok) {
        throw new UnauthorizedException('Google authorization failed');
      }

      const token = (await tokenResponse.json()) as {
        access_token?: string;
      };
      if (!token.access_token) {
        throw new UnauthorizedException('Google authorization failed');
      }

      const profileResponse = await fetch(
        'https://openidconnect.googleapis.com/v1/userinfo',
        {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token.access_token}`,
          },
        },
      );
      if (!profileResponse.ok) {
        throw new UnauthorizedException('Could not read Google profile');
      }

      const profile = (await profileResponse.json()) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
      };
      const email = profile.email?.trim().toLowerCase();
      if (!profile.sub || !email || profile.email_verified !== true) {
        throw new UnauthorizedException('A verified Google email is required');
      }

      const session = await this.auth.googleLogin(profile.sub, email);
      response.clearCookie('trace.google_state', { path: callbackPath });
      const params = new URLSearchParams({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        expiresIn: String(session.expiresIn),
        email: session.user.email,
      });
      response.redirect(`/studio#${params.toString()}`);
    } catch (error) {
      response.clearCookie('trace.google_state', { path: callbackPath });
      const message =
        error instanceof Error ? error.message : 'Google login failed';
      const status = error instanceof UnauthorizedException ? 401 : 500;
      const params = new URLSearchParams({
        google_error: String(status),
        message,
      });
      response.redirect(`/studio?${params.toString()}`);
    }
  }

  @Get('me')
  @HttpCode(200)
  me(@CurrentUser() user: AuthUser) {
    try {
      return user;
    } catch (error) {
      throw normalizeApiError(error);
    }
  }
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

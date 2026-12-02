import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { CurrentUser, Public } from '@nestjs/authentication';
import {
  GithubOAuthCallbackGuard,
  GithubOAuthStartGuard,
  GoogleOAuthCallbackGuard,
  GoogleOAuthStartGuard,
} from './oauth.guards.js';
import {
  getFrontendUrl,
  getOAuthSettings,
  type OAuthProvider,
} from './oauth-config.js';
import type { OAuthIdentity } from './oauth-identity.js';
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
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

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
  @UseGuards(GithubOAuthStartGuard)
  github() {}

  @Public()
  @Get('github/callback')
  @UseGuards(GithubOAuthCallbackGuard)
  async githubCallback(@Req() request: Request, @Res() response: Response) {
    await this.completeOAuthLogin(request, response, 'github');
  }

  @Public()
  @Get('google')
  @UseGuards(GoogleOAuthStartGuard)
  google() {}

  @Public()
  @Get('google/callback')
  @UseGuards(GoogleOAuthCallbackGuard)
  async googleCallback(@Req() request: Request, @Res() response: Response) {
    await this.completeOAuthLogin(request, response, 'google');
  }

  private async completeOAuthLogin(
    request: Request,
    response: Response,
    provider: OAuthProvider,
  ): Promise<void> {
    const settings = getOAuthSettings(provider, this.config);
    const callbackPath = new URL(settings.callbackUrl).pathname;
    try {
      const identity = (request as Request & { user?: OAuthIdentity }).user;
      if (!identity) {
        throw new UnauthorizedException(
          `${provider} did not return an authenticated profile`,
        );
      }

      const session =
        provider === 'google'
          ? await this.auth.googleLogin(identity.providerId, identity.email)
          : await this.auth.githubLogin(identity.providerId, identity.email);
      response.clearCookie(`trace.${provider}_state`, {
        path: callbackPath,
      });
      const params = new URLSearchParams({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        expiresIn: String(session.expiresIn),
        email: session.user.email,
      });
      response.redirect(`${getFrontendUrl(this.config)}#${params.toString()}`);
    } catch (error) {
      response.clearCookie(`trace.${provider}_state`, {
        path: callbackPath,
      });
      const message =
        error instanceof Error ? error.message : `${provider} login failed`;
      const status = error instanceof HttpException ? error.getStatus() : 500;
      const params = new URLSearchParams({
        [`${provider}_error`]: String(status),
        message,
      });
      response.redirect(`${getFrontendUrl(this.config)}?${params.toString()}`);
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

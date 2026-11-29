import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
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

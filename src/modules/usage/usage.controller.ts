import { Controller, Get, HttpCode } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '../auth/auth-user.js';
import { UsageService } from './usage.service.js';

@Controller('usage')
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get()
  @HttpCode(200)
  getCurrentMonth(@CurrentUser() user: AuthUser) {
    return this.usage.getCurrentMonth(user.id);
  }
}

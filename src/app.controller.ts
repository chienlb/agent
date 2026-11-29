import { Controller, Get, HttpCode } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { normalizeApiError } from './common/http/normalize-api-error.js';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get()
  @HttpCode(200)
  getHello(): string {
    try {
      return this.appService.getHello();
    } catch (error) {
      throw normalizeApiError(error);
    }
  }
}

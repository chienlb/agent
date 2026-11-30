import { Module } from '@nestjs/common';
import { LlmModule } from '../../ai/llm/llm.module.js';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { UsageModule } from '../usage/usage.module.js';
import { MessagesController } from './messages.controller.js';
import { MessagesService } from './messages.service.js';

@Module({
  imports: [DatabaseModule, LlmModule, UsageModule],
  controllers: [MessagesController],
  providers: [MessagesService],
})
export class MessagesModule {}

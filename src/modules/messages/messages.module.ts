import { Module } from '@nestjs/common';
import { LlmModule } from '../../ai/llm/llm.module.js';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { MessagesController } from './messages.controller.js';
import { MessagesService } from './messages.service.js';

@Module({
  imports: [DatabaseModule, LlmModule],
  controllers: [MessagesController],
  providers: [MessagesService],
})
export class MessagesModule {}

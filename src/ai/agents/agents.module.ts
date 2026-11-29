import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { LlmModule } from '../llm/llm.module.js';
import { AgentsService } from './application/agents.service.js';
import { AgentsController } from './presentation/agents.controller.js';

@Module({
  imports: [DatabaseModule, LlmModule],
  controllers: [AgentsController],
  providers: [AgentsService],
})
export class AgentsModule {}

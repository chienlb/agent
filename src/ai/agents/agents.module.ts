import { Module } from '@nestjs/common';
import { AgentsController } from './presentation/agents.controller.js';

@Module({
  controllers: [AgentsController]
})
export class AgentsModule {}

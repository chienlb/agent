import { Module } from '@nestjs/common';
import { OrchestratorService } from './orchestrator.service.js';
import { SupervisorService } from './supervisor.service.js';
import { TaskDelegatorService } from './task-delegator.service.js';
import { AgentHandoffService } from './agent-handoff.service.js';

@Module({
  providers: [OrchestratorService, SupervisorService, TaskDelegatorService, AgentHandoffService]
})
export class OrchestrationModule {}

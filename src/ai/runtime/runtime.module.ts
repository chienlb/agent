import { Module } from '@nestjs/common';
import { AgentRuntimeService } from './agent-runtime.service.js';
import { AgentLoopService } from './agent-loop.service.js';
import { ApprovalService } from './approvals/approval.service.js';

@Module({
  providers: [AgentRuntimeService, AgentLoopService, ApprovalService]
})
export class RuntimeModule {}

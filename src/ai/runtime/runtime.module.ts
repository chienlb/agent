import { Module } from '@nestjs/common';
import { AgentLoopService } from './agent-loop.service.js';
import { ApprovalService } from './approvals/approval.service.js';

@Module({
  providers: [AgentLoopService, ApprovalService]
})
export class RuntimeModule {}

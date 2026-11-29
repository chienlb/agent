import { Module } from '@nestjs/common';
import { ToolExecutorService } from './application/tool-executor.service.js';
import { ClockTool } from './application/clock.tool.js';

@Module({
  providers: [ToolExecutorService, ClockTool]
})
export class ToolsModule {}

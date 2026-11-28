import { Module } from '@nestjs/common';
import { ToolExecutorService } from './application/tool-executor.service.js';

@Module({
  providers: [ToolExecutorService]
})
export class ToolsModule {}

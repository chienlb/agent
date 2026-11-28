import { Module } from '@nestjs/common';
import { ContextBuilderService } from './context-builder.service.js';
import { ContextCompressorService } from './context-compressor.service.js';
import { ContextWindowService } from './context-window.service.js';
import { TokenCounterService } from './token-counter.service.js';

@Module({
  providers: [ContextBuilderService, ContextCompressorService, ContextWindowService, TokenCounterService]
})
export class ContextModule {}

import { Module } from '@nestjs/common';
import { MemoryService } from './application/memory.service.js';
import { MemoryRetrievalService } from './application/memory-retrieval.service.js';
import { MemoryConsolidationService } from './application/memory-consolidation.service.js';

@Module({
  providers: [MemoryService, MemoryRetrievalService, MemoryConsolidationService]
})
export class MemoryModule {}

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { EmbeddingService } from './application/embedding.service.js';
import { KnowledgeService } from './application/knowledge.service.js';
import { KnowledgeController } from './presentation/knowledge.controller.js';

@Module({
  imports: [DatabaseModule],
  controllers: [KnowledgeController],
  providers: [EmbeddingService, KnowledgeService],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}

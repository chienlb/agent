import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { envSchema } from './config/env.validation.js';
import { CommonModule } from './common/common.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { StudioController } from './studio/studio.controller.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { WorkspacesModule } from './modules/workspaces/workspaces.module.js';
import { ConversationsModule } from './modules/conversations/conversations.module.js';
import { MessagesModule } from './modules/messages/messages.module.js';
import { FilesModule } from './modules/files/files.module.js';
import { CredentialsModule } from './modules/credentials/credentials.module.js';
import { UsageModule } from './modules/usage/usage.module.js';
import { LlmModule } from './ai/llm/llm.module.js';
import { AgentsModule } from './ai/agents/agents.module.js';
import { RuntimeModule } from './ai/runtime/runtime.module.js';
import { OrchestrationModule } from './ai/orchestration/orchestration.module.js';
import { MemoryModule } from './ai/memory/memory.module.js';
import { KnowledgeModule } from './ai/knowledge/knowledge.module.js';
import { ContextModule } from './ai/context/context.module.js';
import { ToolsModule } from './ai/tools/tools.module.js';
import { McpModule } from './ai/mcp/mcp.module.js';
import { WorkflowsModule } from './ai/workflows/workflows.module.js';
import { PromptsModule } from './ai/prompts/prompts.module.js';
import { GuardrailsModule } from './ai/guardrails/guardrails.module.js';
import { EvaluationModule } from './ai/evaluation/evaluation.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { RedisModule } from './infrastructure/redis/redis.module.js';
import { QueueModule } from './infrastructure/queue/queue.module.js';
import { StorageModule } from './infrastructure/storage/storage.module.js';
import { RateLimitModule } from './security/rate-limit/rate-limit.module.js';
import { SecurityModule } from './security/security.module.js';
import { ObservabilityModule } from './observability/observability.module.js';
import { HealthModule } from './observability/health/health.module.js';
import { WorkersModule } from './workers/workers.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'trace',
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envSchema,
    }),
    CommonModule,
    AuthModule,
    RateLimitModule,
    UsersModule,
    WorkspacesModule,
    ConversationsModule,
    MessagesModule,
    FilesModule,
    CredentialsModule,
    UsageModule,
    LlmModule,
    AgentsModule,
    RuntimeModule,
    OrchestrationModule,
    MemoryModule,
    KnowledgeModule,
    ContextModule,
    ToolsModule,
    McpModule,
    WorkflowsModule,
    PromptsModule,
    GuardrailsModule,
    EvaluationModule,
    DatabaseModule,
    RedisModule,
    QueueModule,
    StorageModule,
    SecurityModule,
    ObservabilityModule,
    HealthModule,
    WorkersModule,
  ],
  controllers: [AppController, StudioController],
  providers: [AppService],
})
export class AppModule {}

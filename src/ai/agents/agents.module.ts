import { Module } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { agentModels, agentModelKey } from '../llm/application/agent-models.js';
import { ToolsModule } from '../tools/tools.module.js';
import { AgentRuntimeService } from '../runtime/agent-runtime.service.js';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { AgentsService } from './application/agents.service.js';
import { AgentExecutionService } from './application/agent-execution.service.js';
import { AgentsController } from './presentation/agents.controller.js';

@Module({
  imports: [DatabaseModule, ToolsModule, AiModule.forRootAsync({ imports: [ConfigModule], inject: [ConfigService], useFactory: (config: ConfigService) => {
    const providers = {
      openai: createOpenAI({ apiKey: config.get<string>('OPENAI_API_KEY') }),
      anthropic: createAnthropic({ apiKey: config.get<string>('ANTHROPIC_API_KEY') }),
      gemini: createGoogleGenerativeAI({ apiKey: config.get<string>('GEMINI_API_KEY') }),
      groq: createGroq({ apiKey: config.get<string>('GROQ_API_KEY') }),
    };
    const models = Object.fromEntries((Object.keys(agentModels) as (keyof typeof agentModels)[]).flatMap((provider) =>
      agentModels[provider].map(({ id, input, output }) => [agentModelKey(provider, id), { model: providers[provider](id), pricing: { input, output } }]),
    ));
    return { models, defaults: { timeout: '60s' as const, retry: false as const } };
  } })],
  controllers: [AgentsController],
  providers: [AgentsService, AgentExecutionService, AgentRuntimeService],
})
export class AgentsModule {}

import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiService } from '@nestjs/ai';
import { llmProviderLabel, providerEnv, type LlmProvider } from '../llm/application/providers.js';
import { agentModelKey, isAgentModel } from '../llm/application/agent-models.js';

@Injectable()
export class AgentRuntimeService {
  constructor(private readonly ai: AiService, private readonly config: ConfigService) {}

  async run(input: { prompt: string; instructions: string; provider: LlmProvider; model: string; tools: string[]; userId: string }) {
    if (!this.config.get<string>(providerEnv(input.provider))) {
      throw new ServiceUnavailableException(`${llmProviderLabel[input.provider]} is not configured`);
    }
    if (!isAgentModel(input.provider, input.model)) throw new ServiceUnavailableException('Agent model is not configured');
    const result = await this.ai.generateText({
      model: agentModelKey(input.provider, input.model),
      instructions: input.instructions,
      prompt: input.prompt,
      tools: input.tools,
      caller: { user: { id: input.userId } },
      maxSteps: 5,
      maxOutputTokens: 1024,
      budget: { maxTokens: 20000, maxCost: 0.05 },
      abortSignal: AbortSignal.timeout(120000),
    });
    if (result.finishReason !== 'stop' || !result.text.trim()) {
      throw new BadGatewayException('Agent did not finish with a complete answer');
    }
    return result;
  }
}

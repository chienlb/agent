import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiService } from '@nestjs/ai';
import { llmProviderLabel, providerEnv, type LlmProvider } from '../llm/application/providers.js';
import { agentModelKey, isAgentModel } from '../llm/application/agent-models.js';
import type { UIMessageChunk } from 'ai';

const MAX_OUTPUT_TOKENS = 1024;

export class IncompleteAgentAnswerError extends BadGatewayException {
  constructor(reason: string, tokens: number | undefined, steps: number | undefined) {
    const labels: Record<string, string> = {
      length: 'model reached its output token limit (1024)',
      'tool-calls': 'agent reached its model call limit (5)',
      'content-filter': 'provider blocked the response with a content filter',
      error: 'provider reported an error',
      stop: 'model returned an empty answer',
    };
    const safeReason = Object.hasOwn(labels, reason) ? reason : 'other';
    super(`Agent did not finish: ${labels[safeReason] ?? 'model stopped without a complete answer'} (finishReason=${safeReason}, tokens=${tokens ?? 'unknown'}, steps=${steps ?? 'unknown'})`);
  }
}

@Injectable()
export class AgentRuntimeService {
  constructor(private readonly ai: AiService, private readonly config: ConfigService) {}

  async run(input: { prompt: string; instructions: string; provider: LlmProvider; model: string; tools: string[]; userId: string; signal?: AbortSignal; onEvent?: (event: UIMessageChunk) => Promise<void> }) {
    if (!this.config.get<string>(providerEnv(input.provider))) {
      throw new ServiceUnavailableException(`${llmProviderLabel[input.provider]} is not configured`);
    }
    if (!isAgentModel(input.provider, input.model)) throw new ServiceUnavailableException('Agent model is not configured');
    const options = {
      model: agentModelKey(input.provider, input.model),
      instructions: `${input.instructions}\n\nKeep the final answer concise and within the output token limit. Prioritize the most important points and a complete ending.`,
      prompt: input.prompt,
      tools: input.tools,
      caller: { user: { id: input.userId } },
      maxSteps: 5,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      budget: { maxTokens: 20000, maxCost: 0.05 },
      abortSignal: input.signal ? AbortSignal.any([input.signal, AbortSignal.timeout(120000)]) : AbortSignal.timeout(120000),
    };
    let result;
    if (input.onEvent) {
      const stream = this.ai.streamText(options);
      const reader = stream.toUIMessageStream().getReader();
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          await input.onEvent(chunk.value);
        }
        result = await stream.result;
      } catch (error) {
        stream.abort();
        throw error;
      } finally { reader.releaseLock(); }
    } else {
      result = await this.ai.generateText(options);
    }
    if (result.finishReason === 'length' && result.text.trim()) {
      return { ...result, text: `${result.text.trimEnd()}\n\n[Phản hồi đã bị cắt do đạt giới hạn ${MAX_OUTPUT_TOKENS} token đầu ra.]` };
    }
    if (result.finishReason !== 'stop' || !result.text.trim()) {
      throw new IncompleteAgentAnswerError(result.finishReason, result.usage?.totalTokens, result.steps?.length);
    }
    return result;
  }
}

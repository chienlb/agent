import { BadGatewayException } from '@nestjs/common';
import type { AiService } from '@nestjs/ai';
import type { ConfigService } from '@nestjs/config';
import { AgentRuntimeService } from './agent-runtime.service.js';

describe('AgentRuntimeService', () => {
  it('passes the allowlist and limits to the agent loop', async () => {
    const ai = { generateText: vi.fn().mockResolvedValue({ text: 'Done', finishReason: 'stop' }) };
    const runtime = new AgentRuntimeService(ai as unknown as AiService, { get: () => 'key' } as unknown as ConfigService);
    await runtime.run({ prompt: 'Time?', instructions: 'Help', provider: 'openai', model: 'gpt-5.4-mini', tools: ['current_time'], userId: 'user' });
    expect(ai.generateText).toHaveBeenCalledWith(expect.objectContaining({ model: 'openai:gpt-5.4-mini', tools: ['current_time'], caller: { user: { id: 'user' } }, maxSteps: 5, maxOutputTokens: 1024, budget: { maxTokens: 20000, maxCost: 0.05 }, abortSignal: expect.any(AbortSignal) }));
  });

  it('does not return an incomplete answer when the step limit is reached', async () => {
    const ai = { generateText: vi.fn().mockResolvedValue({ text: '', finishReason: 'tool-calls' }) };
    const runtime = new AgentRuntimeService(ai as unknown as AiService, { get: () => 'key' } as unknown as ConfigService);
    await expect(runtime.run({ prompt: 'Time?', instructions: 'Help', provider: 'openai', model: 'gpt-5.4-mini', tools: ['current_time'], userId: 'user' })).rejects.toBeInstanceOf(BadGatewayException);
  });
  it('rejects a provider without a configured key before calling the model', async () => {
    const ai = { generateText: vi.fn() };
    const runtime = new AgentRuntimeService(ai as unknown as AiService, { get: () => undefined } as unknown as ConfigService);
    await expect(runtime.run({ prompt: 'Hi', instructions: 'Help', provider: 'groq', model: 'openai/gpt-oss-120b', tools: [], userId: 'user' })).rejects.toThrow('Groq is not configured');
    expect(ai.generateText).not.toHaveBeenCalled();
  });
});

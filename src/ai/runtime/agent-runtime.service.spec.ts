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
  it('returns available text with a clear warning when the output limit is reached', async () => {
    const ai = { generateText: vi.fn().mockResolvedValue({ text: 'private answer', finishReason: 'length', usage: { totalTokens: 1024 }, steps: [{}] }) };
    const runtime = new AgentRuntimeService(ai as unknown as AiService, { get: () => 'key' } as unknown as ConfigService);
    await expect(runtime.run({ prompt: 'private prompt', instructions: 'Help', provider: 'openai', model: 'gpt-5.4-mini', tools: [], userId: 'user' })).resolves.toMatchObject({ text: expect.stringContaining('private answer\n\n[Phản hồi đã bị cắt') });
    expect(ai.generateText).toHaveBeenCalledWith(expect.objectContaining({ instructions: expect.stringContaining('within the output token limit'), maxOutputTokens: 1024 }));
  });
  it('reports the limit as an error when no visible text was generated', async () => {
    const ai = { generateText: vi.fn().mockResolvedValue({ text: '', finishReason: 'length', usage: { totalTokens: 1024 }, steps: [{}] }) };
    const runtime = new AgentRuntimeService(ai as unknown as AiService, { get: () => 'key' } as unknown as ConfigService);
    await expect(runtime.run({ prompt: 'Hi', instructions: 'Help', provider: 'openai', model: 'gpt-5.4-mini', tools: [], userId: 'user' })).rejects.toThrow('finishReason=length');
  });
});

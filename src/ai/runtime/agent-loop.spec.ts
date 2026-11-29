import { Module } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { MockLanguageModelV3 } from 'ai/test';
import { ClockTool } from '../tools/application/clock.tool.js';
import { AgentRuntimeService } from './agent-runtime.service.js';

describe('agent tool loop', () => {
  it('calls the allowed tool and passes its result back to the model', async () => {
    const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };
    const model = new MockLanguageModelV3({ doGenerate: [
      { content: [{ type: 'tool-call', toolCallId: 'call-1', toolName: 'current_time', input: '{}' }], finishReason: { unified: 'tool-calls', raw: undefined }, usage, warnings: [] },
      { content: [{ type: 'text', text: 'Finished' }], finishReason: { unified: 'stop', raw: undefined }, usage, warnings: [] },
    ] });
    @Module({ imports: [AiModule.forRoot({ models: { 'groq:openai/gpt-oss-120b': { model, pricing: { input: 0.15, output: 0.6 } } }, defaults: { retry: false } })], providers: [AgentRuntimeService, ClockTool, { provide: ConfigService, useValue: { get: () => 'test-key' } }] })
    class ProbeModule {}
    const module = await Test.createTestingModule({ imports: [ProbeModule] }).compile();
    const app = module.createNestApplication();
    await app.init();
    try {
      const result = await app.get(AgentRuntimeService).run({ prompt: 'What time is it?', instructions: 'Use the clock', provider: 'groq', model: 'openai/gpt-oss-120b', tools: ['current_time'], userId: 'user' });
      expect(result.text).toBe('Finished');
      expect(result.toolResults).toEqual([expect.objectContaining({ toolName: 'current_time', output: { utc: expect.any(String) } })]);
      expect(model.doGenerateCalls).toHaveLength(2);
      expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('utc');
    } finally {
      await app.close();
    }
  });

  it('stops before another model call when the reported cost exceeds the budget', async () => {
    const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1000, text: 1000, reasoning: 0 } };
    const model = new MockLanguageModelV3({ doGenerate: { content: [{ type: 'tool-call', toolCallId: 'call-1', toolName: 'current_time', input: '{}' }], finishReason: { unified: 'tool-calls', raw: undefined }, usage, warnings: [] } });
    @Module({ imports: [AiModule.forRoot({ models: { 'groq:openai/gpt-oss-120b': { model, pricing: { input: 0.15, output: 100 } } }, defaults: { retry: false } })], providers: [AgentRuntimeService, ClockTool, { provide: ConfigService, useValue: { get: () => 'test-key' } }] })
    class BudgetProbeModule {}
    const module = await Test.createTestingModule({ imports: [BudgetProbeModule] }).compile();
    const app = module.createNestApplication();
    await app.init();
    try {
      await expect(app.get(AgentRuntimeService).run({ prompt: 'Time?', instructions: 'Use clock', provider: 'groq', model: 'openai/gpt-oss-120b', tools: ['current_time'], userId: 'user' })).rejects.toThrow();
      expect(model.doGenerateCalls).toHaveLength(1);
    } finally {
      await app.close();
    }
  });
});

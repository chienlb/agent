import 'dotenv/config';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiModule } from '@nestjs/ai';
import { createGroq } from '@ai-sdk/groq';
import { Test } from '@nestjs/testing';
import { ClockTool } from '../src/ai/tools/application/clock.tool.js';
import { AgentRuntimeService } from '../src/ai/runtime/agent-runtime.service.js';

describe.skipIf(process.env.RUN_AGENT_LIVE_TEST !== '1')('Groq agent integration', () => {
  it('calls the UTC clock and responds', async () => {
    const key = process.env.GROQ_API_KEY;
    if (!key) throw new Error('GROQ_API_KEY is required');
    const model = createGroq({ apiKey: key })('openai/gpt-oss-120b');
    @Module({ imports: [AiModule.forRoot({ models: { 'groq:openai/gpt-oss-120b': { model, pricing: { input: 0.15, output: 0.6 } } }, defaults: { retry: false } })], providers: [AgentRuntimeService, ClockTool, { provide: ConfigService, useValue: { get: () => key } }] })
    class LiveModule {}
    const fixture = await Test.createTestingModule({ imports: [LiveModule] }).compile();
    const app = fixture.createNestApplication();
    await app.init();
    try {
      const events: string[] = [];
      const result = await app.get(AgentRuntimeService).run({ provider: 'groq', model: 'openai/gpt-oss-120b', tools: ['current_time'], userId: 'live-test', instructions: 'Always call current_time before answering.', prompt: 'What is the current UTC time?', onEvent: async (event) => { events.push(event.type); } });
      expect(result.text.trim().length).toBeGreaterThan(0);
      expect(result.toolResults).toEqual(expect.arrayContaining([expect.objectContaining({ toolName: 'current_time', output: { utc: expect.any(String) } })]));
      expect(events).toEqual(expect.arrayContaining(['start-step', 'tool-input-available', 'tool-output-available', 'finish-step']));
    } finally { await app.close(); }
  }, 120000);
});

import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { LlmController } from './llm.controller.js';

describe('LlmController', () => {
  it('lists provider availability and model catalogs', () => {
    const config = {
      get: vi.fn((key: string) =>
        key === 'OPENAI_API_KEY' ? 'test-key' : undefined,
      ),
    };
    const controller = new LlmController(config as unknown as ConfigService);

    const result = controller.list();

    expect(result.defaultProvider).toBe('openai');
    expect(result.providers.find((provider) => provider.id === 'openai')).toMatchObject({
      configured: true,
      chatModel: 'gpt-5.4-mini',
      agent: { supported: true },
    });
    expect(result.providers.find((provider) => provider.id === 'you')).toMatchObject({
      configured: false,
      chat: { streaming: false, maxOutputTokens: null },
      agent: { supported: false, models: [] },
    });
    expect(result.embedding).toEqual({
      provider: 'openai',
      model: 'text-embedding-3-small',
      dimensions: 1_536,
      maxDocumentCharacters: 50_000,
    });
  });
});

import { ConfigService } from '@nestjs/config';
import { PayloadTooLargeException } from '@nestjs/common';
import { LlmService } from './llm.service.js';
import { selectProvider } from './providers.js';

describe('selectProvider', () => {
  it('picks the first configured provider', () => {
    expect(
      selectProvider(undefined, { groq: 'g', anthropic: 'a', openai: 'o' }),
    ).toEqual({ provider: 'openai' });
    expect(selectProvider(undefined, { groq: 'g' })).toEqual({
      provider: 'groq',
    });
  });

  it('keeps a requested provider that has a key', () => {
    expect(selectProvider('gemini', { gemini: 'g', openai: 'o' })).toEqual({
      provider: 'gemini',
    });
  });

  it('reports a requested provider with no key separately from none at all', () => {
    expect(selectProvider('groq', { openai: 'o' })).toEqual({
      error: 'missing',
    });
    expect(selectProvider(undefined, {})).toEqual({ error: 'none' });
    expect(selectProvider(undefined, { openai: '' })).toEqual({
      error: 'none',
    });
  });
});

describe('LlmService', () => {
  it('does not call a model when no API key is configured', async () => {
    const config = { get: vi.fn().mockReturnValue(undefined) };
    const service = new LlmService(config as unknown as ConfigService);

    await expect(
      service.complete([{ role: 'USER', content: 'Hello' }]),
    ).rejects.toThrow('Language model is not configured');
  });

  it('names the provider when that provider has no key', async () => {
    const config = { get: vi.fn().mockReturnValue(undefined) };
    const service = new LlmService(config as unknown as ConfigService);

    await expect(
      service.complete([{ role: 'USER', content: 'Hello' }], 'anthropic'),
    ).rejects.toThrow('Anthropic is not configured');
  });

  it('rejects conversation history above the documented character limit', async () => {
    const config = {
      get: vi.fn((key: string) =>
        key === 'OPENAI_API_KEY' ? 'test-key' : undefined,
      ),
    };
    const service = new LlmService(config as unknown as ConfigService);

    await expect(
      service.complete([{ role: 'USER', content: 'a'.repeat(100_001) }]),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
    await expect(
      service.stream([{ role: 'USER', content: 'a'.repeat(100_001) }]).next(),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });
});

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
    expect(selectProvider('you', { you: 'y', openai: 'o' })).toEqual({
      provider: 'you',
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
  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

  it('uses the You.com Research API and returns its cited answer', async () => {
    const config = {
      get: vi.fn((key: string) =>
        key === 'YDC_API_KEY' ? 'test-key' : undefined,
      ),
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          output: {
            content: 'Research answer [[1]]',
            content_type: 'text',
            sources: [{ url: 'https://example.com' }],
          },
          warnings: [],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const service = new LlmService(config as unknown as ConfigService);

    await expect(
      service.complete(
        [
          { role: 'SYSTEM', content: 'Answer accurately.' },
          { role: 'USER', content: 'Find current facts.' },
        ],
        'you',
      ),
    ).resolves.toEqual({
      content: 'Research answer [[1]]',
      provider: 'you',
      model: 'research-lite',
      usage: null,
    });

    const [url, request] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.you.com/v1/research');
    expect(request.headers).toEqual({
      'X-API-Key': 'test-key',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(request.body as string)).toEqual({
      input:
        'SYSTEM:\nAnswer accurately.\n\nUSER:\nFind current facts.',
      research_effort: 'lite',
    });
  });

  it('emits the Research API answer as one completed stream chunk', async () => {
    const config = {
      get: vi.fn((key: string) =>
        key === 'YDC_API_KEY' ? 'test-key' : undefined,
      ),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            output: { content: 'Full research answer', content_type: 'text', sources: [] },
            warnings: [],
          }),
          { status: 200 },
        ),
      ),
    );
    const service = new LlmService(config as unknown as ConfigService);
    const events = [];
    for await (const event of service.stream(
      [{ role: 'USER', content: 'Research this' }],
      'you',
    )) {
      events.push(event);
    }

    expect(events).toEqual([
      { type: 'provider', provider: 'you', model: 'research-lite' },
      { type: 'delta', text: 'Full research answer' },
      { type: 'usage', usage: null },
    ]);
  });

  it('rejects You.com Research input above its API limit', async () => {
    const config = {
      get: vi.fn((key: string) =>
        key === 'YDC_API_KEY' ? 'test-key' : undefined,
      ),
    };
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const service = new LlmService(config as unknown as ConfigService);

    await expect(
      service.complete(
        [{ role: 'USER', content: 'a'.repeat(40_001) }],
        'you',
      ),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { YouSearchService } from './you-search.service.js';

describe('YouSearchService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('requires YDC_API_KEY', async () => {
    const config = { get: vi.fn().mockReturnValue(undefined) };
    const service = new YouSearchService(
      config as unknown as ConfigService,
    );

    await expect(service.search('NestJS')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('returns web search results', async () => {
    const config = { get: vi.fn().mockReturnValue('test-key') };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            results: {
              web: [
                {
                  title: 'NestJS',
                  url: 'https://nestjs.com',
                  description: 'Framework documentation',
                  snippets: ['Build Node.js applications'],
                },
              ],
            },
          }),
          { status: 200 },
        ),
      ),
    );
    const service = new YouSearchService(
      config as unknown as ConfigService,
    );

    await expect(service.search('NestJS', 5)).resolves.toEqual([
      {
        title: 'NestJS',
        url: 'https://nestjs.com',
        description: 'Framework documentation',
        snippets: ['Build Node.js applications'],
      },
    ]);
  });
});

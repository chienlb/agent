import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmbeddingService } from './embedding.service.js';

describe('EmbeddingService', () => {
  it('fails explicitly when OpenAI embeddings are not configured', async () => {
    const config = {
      get: vi.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new EmbeddingService(config);

    await expect(service.embed(['text'])).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('does not make a provider request for an empty batch', async () => {
    const config = {
      get: vi.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new EmbeddingService(config);

    await expect(service.embed([])).resolves.toEqual([]);
  });
});

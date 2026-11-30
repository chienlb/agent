import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

export const EMBEDDING_MODEL = 'text-embedding-3-small';
export const EMBEDDING_DIMENSIONS = 1536;

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly client: OpenAI | undefined;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('OPENAI_API_KEY');
    this.client = apiKey
      ? new OpenAI({ apiKey, timeout: 20_000, maxRetries: 1 })
      : undefined;
  }

  async embed(texts: readonly string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const client = this.client;
    if (!client) {
      throw new ServiceUnavailableException(
        'OpenAI embeddings are not configured',
      );
    }

    try {
      const response = await client.embeddings.create({
        model: EMBEDDING_MODEL,
        input: [...texts],
        encoding_format: 'float',
      });

      if (response.data.length !== texts.length) {
        throw new BadGatewayException(
          'OpenAI returned an incomplete embedding response',
        );
      }

      return [...response.data]
        .sort((left, right) => left.index - right.index)
        .map(({ embedding }) => {
          if (
            embedding.length !== EMBEDDING_DIMENSIONS ||
            embedding.some((value) => !Number.isFinite(value))
          ) {
            throw new BadGatewayException(
              'OpenAI returned an invalid embedding vector',
            );
          }
          return embedding;
        });
    } catch (error) {
      if (
        error instanceof BadGatewayException ||
        error instanceof ServiceUnavailableException
      ) {
        throw error;
      }
      if (error instanceof OpenAI.APIConnectionError) {
        this.logger.error('OpenAI embedding request failed (connection)');
        throw new ServiceUnavailableException('Embedding provider unavailable');
      }
      if (error instanceof OpenAI.APIError) {
        this.logger.error(
          `OpenAI embedding request failed (${error.status ?? 'unknown'})`,
        );
        throw new BadGatewayException('OpenAI embedding request failed');
      }
      throw error;
    }
  }
}

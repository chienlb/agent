import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type YouSearchResult = {
  title: string;
  url: string;
  description: string;
  snippets: string[];
};

type YouSearchResponse = {
  results?: {
    web?: Array<{
      title?: string;
      url?: string;
      description?: string;
      snippets?: string[];
      contents?: { highlights?: string[] };
    }>;
  };
};

@Injectable()
export class YouSearchService {
  private readonly logger = new Logger(YouSearchService.name);

  constructor(private readonly config: ConfigService) {}

  async search(query: string, limit = 5): Promise<YouSearchResult[]> {
    const apiKey = this.config.get<string>('YDC_API_KEY');
    if (!apiKey) {
      throw new ServiceUnavailableException('You.com Search is not configured');
    }

    try {
      const response = await fetch('https://ydc-index.io/v1/search', {
        method: 'POST',
        headers: {
          'X-API-Key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query,
          count: Math.min(Math.max(limit, 1), 50),
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        this.logger.error(
          `You.com Search failed (${response.status})`,
        );
        throw new BadGatewayException('You.com Search request failed');
      }

      const body = (await response.json()) as YouSearchResponse;
      return (body.results?.web ?? [])
        .map((item) => ({
          title: item.title?.trim() || 'Untitled result',
          url: item.url?.trim() || '',
          description: item.description?.trim() || '',
          snippets:
            item.contents?.highlights?.length
              ? item.contents.highlights
              : item.snippets ?? [],
        }))
        .filter((item) => item.url.length > 0)
        .slice(0, limit);
    } catch (error) {
      if (
        error instanceof BadGatewayException ||
        error instanceof ServiceUnavailableException
      ) {
        throw error;
      }
      this.logger.error('You.com Search request failed (connection)');
      throw new ServiceUnavailableException('You.com Search unavailable');
    }
  }
}

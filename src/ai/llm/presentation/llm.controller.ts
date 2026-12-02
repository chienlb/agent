import { Controller, Get, HttpCode } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Public } from '@nestjs/authentication';
import { agentModels } from '../application/agent-models.js';
import {
  llmProviderLabel,
  llmProviderModel,
  llmProviders,
  providerEnv,
  type LlmProvider,
} from '../application/providers.js';

@Controller('models')
export class LlmController {
  constructor(private readonly config: ConfigService) {}

  @Public()
  @Get()
  @HttpCode(200)
  list() {
    const providers = llmProviders.map((provider) => {
      const configured = this.isConfigured(provider);
      const agent = provider === 'you'
        ? { supported: false, models: [] }
        : {
            supported: true,
            models: agentModels[provider].map((model) => ({
              id: model.id,
              inputPricePerMillionTokensUsd: model.input,
              outputPricePerMillionTokensUsd: model.output,
            })),
          };

      return {
        id: provider,
        label: llmProviderLabel[provider],
        configured,
        chatModel: llmProviderModel[provider],
        chat: {
          streaming: provider !== 'you',
          maxInputCharacters: provider === 'you' ? 40_000 : 100_000,
          maxOutputTokens: provider === 'you' ? null : 1_024,
        },
        agent,
      };
    });

    return {
      defaultProvider:
        providers.find((provider) => provider.configured)?.id ?? null,
      providers,
      embedding: {
        provider: 'openai',
        model: 'text-embedding-3-small',
        dimensions: 1_536,
        maxDocumentCharacters: 50_000,
      },
    };
  }

  private isConfigured(provider: LlmProvider): boolean {
    const key = this.config.get<string>(providerEnv(provider));
    return typeof key === 'string' && key.length > 0;
  }
}

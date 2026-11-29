import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { ApiError, GoogleGenAI } from '@google/genai';
import Groq from 'groq-sdk';
import OpenAI from 'openai';
import {
  llmProviderLabel,
  llmProviderModel,
  providerEnv,
  selectProvider,
  type LlmProvider,
} from './providers.js';

const TIMEOUT_MS = 60_000;
const ANTHROPIC_MAX_TOKENS = 4096;

export type ChatTurn = {
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
};

export type Completion = {
  content: string;
  provider: LlmProvider;
};

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);

  constructor(private readonly config: ConfigService) {}

  async complete(
    messages: readonly ChatTurn[],
    requested?: LlmProvider,
  ): Promise<Completion> {
    const keys = {
      openai: this.config.get<string>(providerEnv('openai')),
      anthropic: this.config.get<string>(providerEnv('anthropic')),
      gemini: this.config.get<string>(providerEnv('gemini')),
      groq: this.config.get<string>(providerEnv('groq')),
    };
    const selected = selectProvider(requested, keys);
    if ('error' in selected) {
      const message =
        selected.error === 'missing' && requested
          ? `${llmProviderLabel[requested]} is not configured`
          : 'Language model is not configured';
      throw new ServiceUnavailableException(message);
    }

    const provider = selected.provider;
    const apiKey = keys[provider];
    if (!apiKey) {
      throw new ServiceUnavailableException(
        `${llmProviderLabel[provider]} is not configured`,
      );
    }

    try {
      const content = await completeWith(provider, apiKey, messages);
      if (content.length === 0) {
        throw new BadGatewayException('Language model returned an empty reply');
      }
      return { content, provider };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      if (isConnectionError(error)) {
        this.logger.error(`Language model request failed (${provider} connection)`);
        throw new ServiceUnavailableException('Language model unavailable');
      }
      const status = providerStatus(error);
      if (status !== undefined) {
        this.logger.error(`Language model request failed (${provider} ${status})`);
        throw new BadGatewayException('Language model request failed');
      }
      throw error;
    }
  }
}

async function completeWith(
  provider: LlmProvider,
  apiKey: string,
  messages: readonly ChatTurn[],
): Promise<string> {
  if (provider === 'openai') {
    return openAiText(
      new OpenAI({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 }),
      llmProviderModel.openai,
      messages,
    );
  }
  if (provider === 'groq') {
    return openAiText(
      new Groq({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 }),
      llmProviderModel.groq,
      messages,
    );
  }
  if (provider === 'anthropic') {
    return anthropicText(apiKey, messages);
  }
  return geminiText(apiKey, messages);
}

type ChatCompletionClient = {
  chat: {
    completions: {
      create: (body: {
        model: string;
        messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
      }) => Promise<{
        choices: Array<{ message?: { content?: string | null } | null }>;
      }>;
    };
  };
};

async function openAiText(
  client: ChatCompletionClient,
  model: string,
  messages: readonly ChatTurn[],
): Promise<string> {
  const completion = await client.chat.completions.create({
    model,
    messages: messages.map((message) => ({
      role: chatRole(message.role),
      content: message.content,
    })),
  });
  return completion.choices[0]?.message?.content?.trim() ?? '';
}

async function anthropicText(
  apiKey: string,
  messages: readonly ChatTurn[],
): Promise<string> {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
  const system = systemText(messages);
  const result = await client.messages.create({
    model: llmProviderModel.anthropic,
    max_tokens: ANTHROPIC_MAX_TOKENS,
    ...(system ? { system } : {}),
    messages: dialogue(messages).map((message) => ({
      role: message.role === 'ASSISTANT' ? 'assistant' : 'user',
      content: message.content,
    })),
  });
  return result.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('')
    .trim();
}

async function geminiText(
  apiKey: string,
  messages: readonly ChatTurn[],
): Promise<string> {
  const ai = new GoogleGenAI({ apiKey });
  const system = systemText(messages);
  const response = await ai.models.generateContent({
    model: llmProviderModel.gemini,
    contents: dialogue(messages).map((message) => ({
      role: message.role === 'ASSISTANT' ? 'model' : 'user',
      parts: [{ text: message.content }],
    })),
    config: {
      ...(system ? { systemInstruction: system } : {}),
      httpOptions: { timeout: TIMEOUT_MS, retryOptions: { attempts: 1 } },
    },
  });
  return response.text?.trim() ?? '';
}

function systemText(messages: readonly ChatTurn[]): string | undefined {
  const parts = messages
    .filter((message) => message.role === 'SYSTEM')
    .map((message) => message.content);
  return parts.length > 0 ? parts.join('\n\n') : undefined;
}

function dialogue(messages: readonly ChatTurn[]): ChatTurn[] {
  const merged: ChatTurn[] = [];
  for (const message of messages) {
    if (message.role === 'SYSTEM') {
      continue;
    }
    const last = merged.at(-1);
    if (last && last.role === message.role) {
      last.content = `${last.content}\n\n${message.content}`;
      continue;
    }
    merged.push({ role: message.role, content: message.content });
  }
  if (merged[0]?.role === 'ASSISTANT') {
    merged.unshift({ role: 'USER', content: 'Continue the conversation.' });
  }
  return merged;
}

function chatRole(role: ChatTurn['role']): 'system' | 'user' | 'assistant' {
  if (role === 'USER') {
    return 'user';
  }
  if (role === 'ASSISTANT') {
    return 'assistant';
  }
  return 'system';
}

function isConnectionError(error: unknown): boolean {
  return (
    error instanceof OpenAI.APIConnectionError ||
    error instanceof Anthropic.APIConnectionError ||
    error instanceof Groq.APIConnectionError ||
    (error instanceof Error &&
      (error.name === 'AbortError' || error.message === 'fetch failed'))
  );
}

function providerStatus(error: unknown): number | undefined {
  if (
    error instanceof OpenAI.APIError ||
    error instanceof Anthropic.APIError ||
    error instanceof Groq.APIError ||
    error instanceof ApiError
  ) {
    return error.status ?? 0;
  }
  return undefined;
}

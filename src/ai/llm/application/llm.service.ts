import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  PayloadTooLargeException,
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
export const CHAT_MAX_OUTPUT_TOKENS = 1024;
const CHAT_MAX_INPUT_CHARS = 100_000;

export type ChatTurn = {
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
};

export type Completion = {
  content: string;
  provider: LlmProvider;
};

export type LlmStreamEvent =
  { type: 'provider'; provider: LlmProvider } | { type: 'delta'; text: string };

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
      assertInputSize(messages);
      const content = await completeWith(
        provider,
        apiKey,
        messages,
        CHAT_MAX_OUTPUT_TOKENS,
      );
      if (content.length === 0) {
        throw new BadGatewayException('Language model returned an empty reply');
      }
      return { content, provider };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      if (isConnectionError(error)) {
        this.logger.error(
          `Language model request failed (${provider} connection)`,
        );
        throw new ServiceUnavailableException('Language model unavailable');
      }
      const status = providerStatus(error);
      if (status !== undefined) {
        this.logger.error(
          `Language model request failed (${provider} ${status})`,
        );
        throw new BadGatewayException('Language model request failed');
      }
      throw error;
    }
  }

  async *stream(
    messages: readonly ChatTurn[],
    requested?: LlmProvider,
  ): AsyncGenerator<LlmStreamEvent> {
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
    assertInputSize(messages);

    yield { type: 'provider', provider };
    try {
      let receivedText = false;
      for await (const text of streamWith(
        provider,
        apiKey,
        messages,
        CHAT_MAX_OUTPUT_TOKENS,
      )) {
        if (!text) continue;
        receivedText = true;
        yield { type: 'delta', text };
      }
      if (!receivedText) {
        throw new BadGatewayException('Language model returned an empty reply');
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (isConnectionError(error)) {
        this.logger.error(
          `Language model stream failed (${provider} connection)`,
        );
        throw new ServiceUnavailableException('Language model unavailable');
      }
      const status = providerStatus(error);
      if (status !== undefined) {
        this.logger.error(
          `Language model stream failed (${provider} ${status})`,
        );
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
  maxOutputTokens: number,
): Promise<string> {
  if (provider === 'openai') {
    return openAiText(
      new OpenAI({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 }),
      llmProviderModel.openai,
      messages,
      maxOutputTokens,
    );
  }
  if (provider === 'groq') {
    return openAiText(
      new Groq({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 }),
      llmProviderModel.groq,
      messages,
      maxOutputTokens,
    );
  }
  if (provider === 'anthropic') {
    return anthropicText(apiKey, messages, maxOutputTokens);
  }
  return geminiText(apiKey, messages, maxOutputTokens);
}

type ChatCompletionClient = {
  chat: {
    completions: {
      create: (body: {
        model: string;
        messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
        max_completion_tokens: number;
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
  maxOutputTokens: number,
): Promise<string> {
  const completion = await client.chat.completions.create({
    model,
    max_completion_tokens: maxOutputTokens,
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
  maxOutputTokens: number,
): Promise<string> {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
  const system = systemText(messages);
  const result = await client.messages.create({
    model: llmProviderModel.anthropic,
    max_tokens: maxOutputTokens,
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
  maxOutputTokens: number,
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
      maxOutputTokens,
      httpOptions: { timeout: TIMEOUT_MS, retryOptions: { attempts: 1 } },
    },
  });
  return response.text?.trim() ?? '';
}

async function* streamWith(
  provider: LlmProvider,
  apiKey: string,
  messages: readonly ChatTurn[],
  maxOutputTokens: number,
): AsyncGenerator<string> {
  if (provider === 'openai') {
    const client = new OpenAI({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
    const stream = await client.chat.completions.create({
      model: llmProviderModel.openai,
      messages: toOpenAiMessages(messages),
      max_completion_tokens: maxOutputTokens,
      stream: true,
    });
    for await (const chunk of stream) {
      const text = chunk.choices[0]?.delta.content;
      if (typeof text === 'string') yield text;
    }
    return;
  }
  if (provider === 'groq') {
    const client = new Groq({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
    const stream = await client.chat.completions.create({
      model: llmProviderModel.groq,
      messages: toOpenAiMessages(messages),
      max_completion_tokens: maxOutputTokens,
      stream: true,
    });
    for await (const chunk of stream) {
      const text = chunk.choices[0]?.delta.content;
      if (typeof text === 'string') yield text;
    }
    return;
  }
  if (provider === 'anthropic') {
    const client = new Anthropic({
      apiKey,
      timeout: TIMEOUT_MS,
      maxRetries: 0,
    });
    const system = systemText(messages);
    const stream = client.messages.stream({
      model: llmProviderModel.anthropic,
      max_tokens: maxOutputTokens,
      ...(system ? { system } : {}),
      messages: dialogue(messages).map((message) => ({
        role: message.role === 'ASSISTANT' ? 'assistant' : 'user',
        content: message.content,
      })),
    });
    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield event.delta.text;
      }
    }
    return;
  }

  const ai = new GoogleGenAI({ apiKey });
  const system = systemText(messages);
  const stream = await ai.models.generateContentStream({
    model: llmProviderModel.gemini,
    contents: dialogue(messages).map((message) => ({
      role: message.role === 'ASSISTANT' ? 'model' : 'user',
      parts: [{ text: message.content }],
    })),
    config: {
      ...(system ? { systemInstruction: system } : {}),
      maxOutputTokens,
      httpOptions: { timeout: TIMEOUT_MS, retryOptions: { attempts: 1 } },
    },
  });
  for await (const chunk of stream) {
    const text = chunk.text;
    if (text) yield text;
  }
}

function toOpenAiMessages(messages: readonly ChatTurn[]) {
  return messages.map((message) => ({
    role: chatRole(message.role),
    content: message.content,
  }));
}

function assertInputSize(messages: readonly ChatTurn[]): void {
  const size = messages.reduce(
    (total, message) => total + message.content.length,
    0,
  );
  if (size > CHAT_MAX_INPUT_CHARS) {
    throw new PayloadTooLargeException(
      `Chat input exceeds the ${CHAT_MAX_INPUT_CHARS} character limit`,
    );
  }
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

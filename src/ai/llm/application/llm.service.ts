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
const YOU_RESEARCH_MAX_INPUT_CHARS = 40_000;

export type ChatTurn = {
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
};

export type Completion = {
  content: string;
  provider: LlmProvider;
  model: string;
  usage: ProviderTokenUsage | null;
};

export type ProviderTokenUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

export type LlmStreamEvent =
  | { type: 'provider'; provider: LlmProvider; model: string }
  | { type: 'delta'; text: string }
  | { type: 'usage'; usage: ProviderTokenUsage | null };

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
      you: this.config.get<string>(providerEnv('you')),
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
      const result = await completeWith(
        provider,
        apiKey,
        messages,
        CHAT_MAX_OUTPUT_TOKENS,
      );
      if (result.content.length === 0) {
        throw new BadGatewayException('Language model returned an empty reply');
      }
      return {
        ...result,
        provider,
        model: llmProviderModel[provider],
      };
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
      you: this.config.get<string>(providerEnv('you')),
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

    yield { type: 'provider', provider, model: llmProviderModel[provider] };
    try {
      let receivedText = false;
      let usage: ProviderTokenUsage | null = null;
      for await (const event of streamWith(
        provider,
        apiKey,
        messages,
        CHAT_MAX_OUTPUT_TOKENS,
      )) {
        if (event.type === 'usage') {
          usage = event.usage;
        } else if (event.text) {
          receivedText = true;
          yield { type: 'delta', text: event.text };
        }
      }
      yield { type: 'usage', usage };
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
): Promise<{ content: string; usage: ProviderTokenUsage | null }> {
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
  if (provider === 'you') {
    return youText(apiKey, messages);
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
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          total_tokens?: number;
        } | null;
      }>;
    };
  };
};

async function openAiText(
  client: ChatCompletionClient,
  model: string,
  messages: readonly ChatTurn[],
  maxOutputTokens: number,
): Promise<{ content: string; usage: ProviderTokenUsage | null }> {
  const completion = await client.chat.completions.create({
    model,
    max_completion_tokens: maxOutputTokens,
    messages: messages.map((message) => ({
      role: chatRole(message.role),
      content: message.content,
    })),
  });
  return {
    content: completion.choices[0]?.message?.content?.trim() ?? '',
    usage: tokenUsage(
      completion.usage?.prompt_tokens,
      completion.usage?.completion_tokens,
      completion.usage?.total_tokens,
    ),
  };
}

async function anthropicText(
  apiKey: string,
  messages: readonly ChatTurn[],
  maxOutputTokens: number,
): Promise<{ content: string; usage: ProviderTokenUsage | null }> {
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
  return {
    content: result.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim(),
    usage: tokenUsage(result.usage.input_tokens, result.usage.output_tokens),
  };
}

class YouApiError extends Error {
  constructor(readonly status: number) {
    super(`You.com API request failed (${status})`);
  }
}

type YouChatResponse = {
  output?: { content?: string; content_type?: string };
};

async function youText(
  apiKey: string,
  messages: readonly ChatTurn[],
): Promise<{ content: string; usage: ProviderTokenUsage | null }> {
  const input = messages
    .map((message) => `${message.role}:\n${message.content}`)
    .join('\n\n');
  if (input.length > YOU_RESEARCH_MAX_INPUT_CHARS) {
    throw new PayloadTooLargeException(
      `You.com Research input exceeds the ${YOU_RESEARCH_MAX_INPUT_CHARS} character limit`,
    );
  }
  const response = await fetch('https://api.you.com/v1/research', {
    method: 'POST',
    headers: {
      'X-API-Key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      input,
      research_effort: 'lite',
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new YouApiError(response.status);

  const body = (await response.json()) as YouChatResponse;
  return {
    content:
      typeof body.output?.content === 'string'
        ? body.output.content.trim()
        : '',
    usage: null,
  };
}

async function* youStream(
  apiKey: string,
  messages: readonly ChatTurn[],
): AsyncGenerator<
  | { type: 'delta'; text: string }
  | { type: 'usage'; usage: ProviderTokenUsage | null }
> {
  const result = await youText(apiKey, messages);
  if (result.content) yield { type: 'delta', text: result.content };
  yield { type: 'usage', usage: result.usage };
}

async function geminiText(
  apiKey: string,
  messages: readonly ChatTurn[],
  maxOutputTokens: number,
): Promise<{ content: string; usage: ProviderTokenUsage | null }> {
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
  return {
    content: response.text?.trim() ?? '',
    usage: tokenUsage(
      response.usageMetadata?.promptTokenCount,
      response.usageMetadata?.candidatesTokenCount,
      response.usageMetadata?.totalTokenCount,
    ),
  };
}

async function* streamWith(
  provider: LlmProvider,
  apiKey: string,
  messages: readonly ChatTurn[],
  maxOutputTokens: number,
): AsyncGenerator<
  | { type: 'delta'; text: string }
  | { type: 'usage'; usage: ProviderTokenUsage | null }
> {
  if (provider === 'openai') {
    const client = new OpenAI({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
    const stream = await client.chat.completions.create({
      model: llmProviderModel.openai,
      messages: toOpenAiMessages(messages),
      max_completion_tokens: maxOutputTokens,
      stream_options: { include_usage: true },
      stream: true,
    });
    let usage: ProviderTokenUsage | null = null;
    for await (const chunk of stream) {
      if (chunk.usage) {
        usage = tokenUsage(
          chunk.usage.prompt_tokens,
          chunk.usage.completion_tokens,
          chunk.usage.total_tokens,
        );
      }
      const text = chunk.choices[0]?.delta.content;
      if (typeof text === 'string') yield { type: 'delta', text };
    }
    yield { type: 'usage', usage };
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
    let usage: ProviderTokenUsage | null = null;
    for await (const chunk of stream) {
      if (chunk.x_groq?.usage) {
        usage = tokenUsage(
          chunk.x_groq.usage.prompt_tokens,
          chunk.x_groq.usage.completion_tokens,
          chunk.x_groq.usage.total_tokens,
        );
      }
      const text = chunk.choices[0]?.delta.content;
      if (typeof text === 'string') yield { type: 'delta', text };
    }
    yield { type: 'usage', usage };
    return;
  }
  if (provider === 'you') {
    for await (const event of youStream(apiKey, messages)) {
      yield event;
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
    let inputTokens: number | undefined;
    let outputTokens: number | undefined;
    for await (const event of stream) {
      if (event.type === 'message_start') {
        inputTokens = event.message.usage.input_tokens;
      } else if (event.type === 'message_delta') {
        outputTokens = event.usage.output_tokens;
      } else if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield { type: 'delta', text: event.delta.text };
      }
    }
    yield { type: 'usage', usage: tokenUsage(inputTokens, outputTokens) };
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
  let usage: ProviderTokenUsage | null = null;
  for await (const chunk of stream) {
    if (chunk.usageMetadata) {
      usage = tokenUsage(
        chunk.usageMetadata.promptTokenCount,
        chunk.usageMetadata.candidatesTokenCount,
        chunk.usageMetadata.totalTokenCount,
      );
    }
    const text = chunk.text;
    if (text) yield { type: 'delta', text };
  }
  yield { type: 'usage', usage };
}

function tokenUsage(
  inputTokens: number | undefined,
  outputTokens: number | undefined,
  totalTokens?: number,
): ProviderTokenUsage | null {
  if (
    inputTokens === undefined ||
    outputTokens === undefined ||
    !Number.isSafeInteger(inputTokens) ||
    !Number.isSafeInteger(outputTokens) ||
    inputTokens < 0 ||
    outputTokens < 0
  ) {
    return null;
  }
  return {
    inputTokens,
    outputTokens,
    totalTokens:
      totalTokens !== undefined &&
      Number.isSafeInteger(totalTokens) &&
      totalTokens >= 0
        ? totalTokens
        : inputTokens + outputTokens,
  };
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
      (error.name === 'AbortError' ||
        error.name === 'TimeoutError' ||
        error.message === 'fetch failed'))
  );
}

function providerStatus(error: unknown): number | undefined {
  if (
    error instanceof OpenAI.APIError ||
    error instanceof Anthropic.APIError ||
    error instanceof Groq.APIError ||
    error instanceof ApiError ||
    error instanceof YouApiError
  ) {
    return error.status ?? 0;
  }
  return undefined;
}

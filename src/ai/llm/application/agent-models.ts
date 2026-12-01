import { llmProviderModel, type LlmProvider } from './providers.js';

// USD per million tokens, conservative standard rates checked 2026-11-29.
export const agentModels = {
  openai: [{ id: llmProviderModel.openai, input: 0.75, output: 4.5 }],
  anthropic: [{ id: llmProviderModel.anthropic, input: 0.5, output: 2.5 }],
  gemini: [{ id: llmProviderModel.gemini, input: 1.5, output: 7.5 }],
  groq: [{ id: llmProviderModel.groq, input: 0.15, output: 0.6 }, { id: 'openai/gpt-oss-20b', input: 0.075, output: 0.3 }],
} satisfies Record<
  Exclude<LlmProvider, 'you'>,
  { id: string; input: number; output: number }[]
>;

export function agentModelKey(provider: LlmProvider, model: string): string {
  return `${provider}:${model}`;
}
export function isAgentModel(provider: LlmProvider, model: string): boolean {
  if (provider === 'you') return false;
  return agentModels[provider].some((entry) => entry.id === model);
}

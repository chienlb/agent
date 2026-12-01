export const llmProviders = [
  'openai',
  'anthropic',
  'gemini',
  'groq',
  'you',
] as const;

export type LlmProvider = (typeof llmProviders)[number];

export const llmProviderLabel: Record<LlmProvider, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  groq: 'Groq',
  you: 'You.com',
};

const llmProviderEnv: Record<LlmProvider, string> = {
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  gemini: 'GEMINI_API_KEY',
  groq: 'GROQ_API_KEY',
  you: 'YDC_API_KEY',
};

export const llmProviderModel: Record<LlmProvider, string> = {
  openai: 'gpt-5.4-mini',
  anthropic: 'claude-haiku-5-5',
  gemini: 'gemini-4-hydrogen',
  groq: 'openai/gpt-oss-120b',
  you: 'research-lite',
};

export function providerEnv(provider: LlmProvider): string {
  return llmProviderEnv[provider];
}

export function selectProvider(
  requested: LlmProvider | undefined,
  keys: Partial<Record<LlmProvider, string | undefined>>,
): { provider: LlmProvider } | { error: 'none' | 'missing' } {
  if (requested) {
    return hasKey(keys[requested]) ? { provider: requested } : { error: 'missing' };
  }
  const provider = llmProviders.find((id) => hasKey(keys[id]));
  return provider ? { provider } : { error: 'none' };
}

function hasKey(value: string | undefined): boolean {
  return typeof value === 'string' && value.length > 0;
}

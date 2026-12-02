import { z } from 'zod';

function isOrigin(value: string): boolean {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

const optionalSecret = z
  .string()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().min(1).default('15m'),

  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0),
    )
    .pipe(
      z.array(z.string().refine(isOrigin, 'must be an origin without a path')),
    ),
  FRONTEND_URL: z
    .string()
    .url()
    .refine(isOrigin, 'must be an origin without a path')
    .default('http://localhost:5173'),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
  CHAT_MONTHLY_REQUEST_LIMIT: z.coerce.number().int().positive().default(100),

  OPENAI_API_KEY: optionalSecret,
  ANTHROPIC_API_KEY: optionalSecret,
  GEMINI_API_KEY: optionalSecret,
  GROQ_API_KEY: optionalSecret,
  YDC_API_KEY: optionalSecret,

  GITHUB_CLIENT_ID: optionalSecret,
  GITHUB_CLIENT_SECRET: optionalSecret,
  GITHUB_CALLBACK_URL: z.string().url().optional(),
  GOOGLE_CLIENT_ID: optionalSecret,
  GOOGLE_CLIENT_SECRET: optionalSecret,
  GOOGLE_CALLBACK_URL: z.string().url().optional(),

  OBSERVE_APP_KEY: optionalSecret,
  OBSERVE_APP_SECRET: optionalSecret,
});

export type Env = z.infer<typeof envSchema>;

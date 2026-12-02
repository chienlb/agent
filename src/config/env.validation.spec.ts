import { envSchema } from './env.validation.js';

const validEnv = {
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/trace',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'test-jwt-secret-at-least-32-characters',
};

describe('envSchema', () => {
  it('applies defaults and treats blank provider keys as unset', () => {
    const env = envSchema.parse({
      ...validEnv,
      OPENAI_API_KEY: '',
    });

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.JWT_EXPIRES_IN).toBe('15m');
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.FRONTEND_URL).toBe('http://localhost:5173');
    expect(env.THROTTLE_LIMIT).toBe(100);
    expect(env.CHAT_MONTHLY_REQUEST_LIMIT).toBe(100);
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.GROQ_API_KEY).toBeUndefined();
    expect(env.YDC_API_KEY).toBeUndefined();
  });

  it('coerces PORT from a string', () => {
    const env = envSchema.parse({ ...validEnv, PORT: '4100' });

    expect(env.PORT).toBe(4100);
  });

  it('coerces a configured monthly chat request limit', () => {
    const env = envSchema.parse({
      ...validEnv,
      CHAT_MONTHLY_REQUEST_LIMIT: '250',
    });

    expect(env.CHAT_MONTHLY_REQUEST_LIMIT).toBe(250);
  });

  it('rejects a JWT secret shorter than 32 characters', () => {
    const result = envSchema.safeParse({
      ...validEnv,
      JWT_SECRET: 'too-short',
    });

    expect(result.success).toBe(false);
  });

  it('rejects a missing database url', () => {
    const result = envSchema.safeParse({
      REDIS_URL: validEnv.REDIS_URL,
      JWT_SECRET: validEnv.JWT_SECRET,
    });

    expect(result.success).toBe(false);
  });

  it('parses a comma-separated CORS allowlist', () => {
    const env = envSchema.parse({
      ...validEnv,
      CORS_ORIGINS: 'http://localhost:5173, https://app.example.com',
    });

    expect(env.CORS_ORIGINS).toEqual([
      'http://localhost:5173',
      'https://app.example.com',
    ]);
  });

  it('rejects a CORS wildcard or a URL with a path', () => {
    expect(
      envSchema.safeParse({ ...validEnv, CORS_ORIGINS: '*' }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({
        ...validEnv,
        CORS_ORIGINS: 'https://app.example.com/admin',
      }).success,
    ).toBe(false);
  });

  it('rejects a missing redis url', () => {
    const result = envSchema.safeParse({
      DATABASE_URL: validEnv.DATABASE_URL,
      JWT_SECRET: validEnv.JWT_SECRET,
    });

    expect(result.success).toBe(false);
  });
});

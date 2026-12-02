import { ConfigService } from '@nestjs/config';

export type OAuthProvider = 'github' | 'google';

export type OAuthSettings = {
  clientId?: string;
  clientSecret?: string;
  callbackUrl: string;
};

export function getFrontendUrl(config: ConfigService): string {
  return (
    config.get<string>('FRONTEND_URL')?.replace(/\/$/, '') ??
    'http://localhost:5173'
  );
}

export type ConfiguredOAuthSettings = OAuthSettings & {
  clientId: string;
  clientSecret: string;
};

export function getOAuthSettings(
  provider: OAuthProvider,
  config: ConfigService,
): OAuthSettings {
  const port = String(config.get<string | number>('PORT') ?? '3000');
  if (provider === 'github') {
    return {
      clientId: config.get<string>('GITHUB_CLIENT_ID'),
      clientSecret: config.get<string>('GITHUB_CLIENT_SECRET'),
      callbackUrl:
        config.get<string>('GITHUB_CALLBACK_URL') ??
        `http://localhost:${port}/auth/github/callback`,
    };
  }

  return {
    clientId: config.get<string>('GOOGLE_CLIENT_ID'),
    clientSecret: config.get<string>('GOOGLE_CLIENT_SECRET'),
    callbackUrl:
      config.get<string>('GOOGLE_CALLBACK_URL') ??
      `http://localhost:${port}/auth/google/callback`,
  };
}

export function getConfiguredOAuthSettings(
  provider: OAuthProvider,
  config: ConfigService,
): ConfiguredOAuthSettings | null {
  const settings = getOAuthSettings(provider, config);
  if (!settings.clientId || !settings.clientSecret) {
    return null;
  }
  return {
    ...settings,
    clientId: settings.clientId,
    clientSecret: settings.clientSecret,
  };
}

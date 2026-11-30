export type OAuthProvider = 'github' | 'google';

export type OAuthSettings = {
  clientId?: string;
  clientSecret?: string;
  callbackUrl: string;
};

export type ConfiguredOAuthSettings = OAuthSettings & {
  clientId: string;
  clientSecret: string;
};

export function getOAuthSettings(provider: OAuthProvider): OAuthSettings {
  const port = process.env.PORT ?? '3000';
  if (provider === 'github') {
    return {
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
      callbackUrl:
        process.env.GITHUB_CALLBACK_URL ??
        `http://localhost:${port}/auth/github/callback`,
    };
  }

  return {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackUrl:
      process.env.GOOGLE_CALLBACK_URL ??
      `http://localhost:${port}/auth/google/callback`,
  };
}

export function getConfiguredOAuthSettings(
  provider: OAuthProvider,
): ConfiguredOAuthSettings | null {
  const settings = getOAuthSettings(provider);
  if (!settings.clientId || !settings.clientSecret) {
    return null;
  }
  return {
    ...settings,
    clientId: settings.clientId,
    clientSecret: settings.clientSecret,
  };
}

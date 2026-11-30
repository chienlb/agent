import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import {
  Strategy as GithubPassportStrategy,
  type Profile,
} from 'passport-github2';
import { getOAuthSettings } from './oauth-config.js';
import type { OAuthIdentity } from './oauth-identity.js';

type GithubProfileWithEmailStatus = Omit<Profile, 'emails'> & {
  emails?: Array<{
    value: string;
    primary?: boolean;
    verified?: boolean;
  }>;
};

@Injectable()
export class GithubStrategy extends PassportStrategy(
  GithubPassportStrategy,
  'github',
) {
  constructor(config: ConfigService) {
    const settings = getOAuthSettings('github');

    super({
      clientID:
        config.get<string>('GITHUB_CLIENT_ID') ||
        settings.clientId ||
        'oauth-disabled',
      clientSecret:
        config.get<string>('GITHUB_CLIENT_SECRET') ||
        settings.clientSecret ||
        'oauth-disabled',
      callbackURL:
        config.get<string>('GITHUB_CALLBACK_URL') || settings.callbackUrl,
      scope: ['read:user', 'user:email'],
      allRawEmails: true,
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ): OAuthIdentity {
    const githubProfile = profile as GithubProfileWithEmailStatus;
    const email = githubProfile.emails?.find(
      (item) => item.primary && item.verified,
    )?.value;
    if (!profile.id || !email) {
      throw new UnauthorizedException(
        'A verified primary GitHub email is required',
      );
    }
    return {
      providerId: profile.id,
      email: email.trim().toLowerCase(),
    };
  }
}

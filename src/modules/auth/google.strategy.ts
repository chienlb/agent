import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import {
  Strategy as GooglePassportStrategy,
  type Profile,
} from 'passport-google-oauth20';
import { getOAuthSettings } from './oauth-config.js';
import type { OAuthIdentity } from './oauth-identity.js';

@Injectable()
export class GoogleStrategy extends PassportStrategy(
  GooglePassportStrategy,
  'google',
) {
  constructor(config: ConfigService) {
    const settings = getOAuthSettings('google');

    super({
      clientID:
        config.get<string>('GOOGLE_CLIENT_ID') ||
        settings.clientId ||
        'oauth-disabled',
      clientSecret:
        config.get<string>('GOOGLE_CLIENT_SECRET') ||
        settings.clientSecret ||
        'oauth-disabled',
      callbackURL:
        config.get<string>('GOOGLE_CALLBACK_URL') || settings.callbackUrl,
      scope: ['openid', 'email', 'profile'],
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ): OAuthIdentity {
    const email = profile.emails?.find((item) => item.verified)?.value;
    if (!profile.id || !email || profile._json.email_verified !== true) {
      throw new UnauthorizedException('A verified Google email is required');
    }
    return {
      providerId: profile.id,
      email: email.trim().toLowerCase(),
    };
  }
}

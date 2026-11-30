import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { UsersService } from '../users/users.service.js';
import type { AuthUser } from './auth-user.js';

export type AuthSession = {
  user: AuthUser;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register(email: string, password: string): Promise<AuthSession> {
    const user = await this.users.create(
      email,
      await this.passwordHasher.hash(password),
    );
    const issued = await this.tokens.issue(user.id, { method: 'password' });
    return { user, ...issued };
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const found = await this.users.findCredentials(email);
    const valid =
      found?.passwordHash != null &&
      (await this.passwordHasher.verify(password, found.passwordHash));
    if (!valid || !found) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (
      found.passwordHash != null &&
      this.passwordHasher.needsRehash(found.passwordHash)
    ) {
      await this.users.updatePasswordHash(
        found.user.id,
        await this.passwordHasher.hash(password),
      );
    }
    const issued = await this.tokens.issue(found.user.id, {
      method: 'password',
    });
    return { user: found.user, ...issued };
  }

  async githubLogin(githubId: string, email: string): Promise<AuthSession> {
    let user = await this.users.findByGithubId(githubId);
    if (!user) {
      user = await this.users.findByEmail(email);
      user = user
        ? await this.users.linkGithub(user.id, githubId)
        : await this.users.createGithub(email, githubId);
    }
    const issued = await this.tokens.issue(user.id, { method: 'github' });
    return { user, ...issued };
  }

  async googleLogin(googleId: string, email: string): Promise<AuthSession> {
    let user = await this.users.findByGoogleId(googleId);
    if (!user) {
      user = await this.users.findByEmail(email);
      user = user
        ? await this.users.linkGoogle(user.id, googleId)
        : await this.users.createGoogle(email, googleId);
    }
    const issued = await this.tokens.issue(user.id, { method: 'google' });
    return { user, ...issued };
  }

  async logout(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }

  refresh(refreshToken: string) {
    return this.tokens.refresh(refreshToken);
  }
}

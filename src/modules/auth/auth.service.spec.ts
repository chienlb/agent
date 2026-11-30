import { UnauthorizedException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { AuthService } from './auth.service.js';
import type { UsersService } from '../users/users.service.js';
import type { TokenService } from '@nestjs/authentication';

describe('AuthService', () => {
  const users = {
    create: vi.fn(),
    createGithub: vi.fn(),
    createGoogle: vi.fn(),
    findByEmail: vi.fn(),
    findByGithubId: vi.fn(),
    findByGoogleId: vi.fn(),
    linkGithub: vi.fn(),
    linkGoogle: vi.fn(),
    findCredentials: vi.fn(),
    updatePasswordHash: vi.fn(),
  };
  const tokens = {
    issue: vi.fn(),
    revoke: vi.fn(),
  };
  const passwordHasher = new PasswordHasher({ logN: 10 });
  const service = new AuthService(
    users as unknown as UsersService,
    passwordHasher,
    tokens as unknown as TokenService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('checks the password when the email is unknown', async () => {
    users.findCredentials.mockResolvedValue(null);
    await expect(service.login('a@b.com', 'password1')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a wrong password with the same error', async () => {
    const hash = await passwordHasher.hash('password1');
    users.findCredentials.mockResolvedValue({
      user: { id: 'user-1', email: 'a@b.com' },
      passwordHash: hash,
    });

    await expect(service.login('a@b.com', 'wrong-password')).rejects.toThrow(
      'Invalid email or password',
    );
    expect(tokens.issue).not.toHaveBeenCalled();
  });

  it('issues tokens for a matching password', async () => {
    const hash = await passwordHasher.hash('password1');
    users.findCredentials.mockResolvedValue({
      user: { id: 'user-1', email: 'a@b.com' },
      passwordHash: hash,
    });
    tokens.issue.mockResolvedValue({
      accessToken: 'access',
      expiresIn: 900,
      refreshToken: 'refresh',
    });

    await expect(service.login('a@b.com', 'password1')).resolves.toEqual({
      user: { id: 'user-1', email: 'a@b.com' },
      accessToken: 'access',
      expiresIn: 900,
      refreshToken: 'refresh',
    });
  });

  it('revokes the refresh token on logout', async () => {
    tokens.revoke.mockResolvedValue(true);

    await service.logout('refresh');

    expect(tokens.revoke).toHaveBeenCalledWith('refresh');
  });

  it('links an existing email to GitHub', async () => {
    users.findByGithubId.mockResolvedValue(null);
    users.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
    });
    users.linkGithub.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
    });
    tokens.issue.mockResolvedValue({
      accessToken: 'access',
      expiresIn: 900,
      refreshToken: 'refresh',
    });

    await expect(service.githubLogin('12345', 'a@b.com')).resolves.toEqual({
      user: { id: 'user-1', email: 'a@b.com' },
      accessToken: 'access',
      expiresIn: 900,
      refreshToken: 'refresh',
    });
    expect(users.linkGithub).toHaveBeenCalledWith('user-1', '12345');
  });

  it('links an existing email to Google', async () => {
    users.findByGoogleId.mockResolvedValue(null);
    users.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
    });
    users.linkGoogle.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
    });
    tokens.issue.mockResolvedValue({
      accessToken: 'access',
      expiresIn: 900,
      refreshToken: 'refresh',
    });

    await expect(
      service.googleLogin('google-sub-1', 'a@b.com'),
    ).resolves.toEqual({
      user: { id: 'user-1', email: 'a@b.com' },
      accessToken: 'access',
      expiresIn: 900,
      refreshToken: 'refresh',
    });
    expect(users.linkGoogle).toHaveBeenCalledWith('user-1', 'google-sub-1');
    expect(tokens.issue).toHaveBeenCalledWith('user-1', { method: 'google' });
  });
});

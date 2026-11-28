import { UnauthorizedException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { AuthService } from './auth.service.js';
import type { UsersService } from '../users/users.service.js';
import type { TokenService } from '@nestjs/authentication';

describe('AuthService', () => {
  const users = {
    create: vi.fn(),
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
    const verify = vi.spyOn(passwordHasher, 'verify');

    await expect(service.login('a@b.com', 'password1')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(verify).toHaveBeenCalledWith('password1', undefined);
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
});

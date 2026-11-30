import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';

export type UserCredentials = {
  user: AuthUser;
  passwordHash: string | null;
};

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(email: string, passwordHash: string): Promise<AuthUser> {
    try {
      return await this.prisma.user.create({
        data: { email, passwordHash },
        select: { id: true, email: true },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async findById(id: string): Promise<AuthUser | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true },
    });
  }

  async findCredentials(email: string): Promise<UserCredentials | null> {
    const row = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    });
    if (!row) {
      return null;
    }
    return {
      user: { id: row.id, email: row.email },
      passwordHash: row.passwordHash,
    };
  }

  async findByEmail(email: string): Promise<AuthUser | null> {
    return this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });
  }

  async findByGithubId(githubId: string): Promise<AuthUser | null> {
    return this.prisma.user.findUnique({
      where: { githubId },
      select: { id: true, email: true },
    });
  }

  async findByGoogleId(googleId: string): Promise<AuthUser | null> {
    return this.prisma.user.findUnique({
      where: { googleId },
      select: { id: true, email: true },
    });
  }

  async createGithub(email: string, githubId: string): Promise<AuthUser> {
    try {
      return await this.prisma.user.create({
        data: { email, githubId, passwordHash: null },
        select: { id: true, email: true },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async createGoogle(email: string, googleId: string): Promise<AuthUser> {
    try {
      return await this.prisma.user.create({
        data: { email, googleId, passwordHash: null },
        select: { id: true, email: true },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async linkGithub(id: string, githubId: string): Promise<AuthUser> {
    return this.prisma.user.update({
      where: { id },
      data: { githubId },
      select: { id: true, email: true },
    });
  }

  async linkGoogle(id: string, googleId: string): Promise<AuthUser> {
    return this.prisma.user.update({
      where: { id },
      data: { googleId },
      select: { id: true, email: true },
    });
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash },
    });
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

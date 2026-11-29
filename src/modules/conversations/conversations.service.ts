import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

const conversationSelect = {
  id: true,
  name: true,
  workspaceId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type ConversationView = {
  id: string;
  name: string;
  workspaceId: string;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class ConversationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    ownerId: string,
    workspaceId: string,
    name: string,
  ): Promise<ConversationView> {
    await this.requireWorkspace(ownerId, workspaceId);
    try {
      return await this.prisma.conversation.create({
        data: { name, workspaceId },
        select: conversationSelect,
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new NotFoundException('Workspace not found');
      }
      throw error;
    }
  }

  async list(ownerId: string, workspaceId: string): Promise<ConversationView[]> {
    await this.requireWorkspace(ownerId, workspaceId);
    return this.prisma.conversation.findMany({
      where: { workspaceId },
      select: conversationSelect,
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findOne(
    ownerId: string,
    workspaceId: string,
    id: string,
  ): Promise<ConversationView> {
    await this.requireWorkspace(ownerId, workspaceId);
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, workspaceId },
      select: conversationSelect,
    });
    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }
    return conversation;
  }

  async update(
    ownerId: string,
    workspaceId: string,
    id: string,
    name: string,
  ): Promise<ConversationView> {
    await this.requireWorkspace(ownerId, workspaceId);
    const updated = await this.prisma.conversation.updateMany({
      where: { id, workspaceId },
      data: { name },
    });
    if (updated.count === 0) {
      throw new NotFoundException('Conversation not found');
    }
    return this.findOne(ownerId, workspaceId, id);
  }

  async remove(ownerId: string, workspaceId: string, id: string): Promise<void> {
    await this.requireWorkspace(ownerId, workspaceId);
    const deleted = await this.prisma.conversation.deleteMany({
      where: { id, workspaceId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Conversation not found');
    }
  }

  private async requireWorkspace(ownerId: string, workspaceId: string): Promise<void> {
    const workspace = await this.prisma.workspace.findFirst({
      where: { id: workspaceId, ownerId },
      select: { id: true },
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }
  }
}

function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2003'
  );
}

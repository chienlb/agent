import { Injectable, NotFoundException } from '@nestjs/common';
import { LlmService } from '../../ai/llm/application/llm.service.js';
import type { LlmProvider } from '../../ai/llm/application/providers.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { MessageRoleName } from './messages.schemas.js';

const messageSelect = {
  id: true,
  content: true,
  role: true,
  conversationId: true,
  authorId: true,
  provider: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type MessageView = {
  id: string;
  content: string;
  role: MessageRoleName;
  conversationId: string;
  authorId: string | null;
  provider: LlmProvider | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ReplyView = {
  user: MessageView;
  assistant: MessageView;
  provider: LlmProvider;
};

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmService,
  ) {}

  async reply(
    userId: string,
    workspaceId: string,
    conversationId: string,
    content: string,
    provider?: LlmProvider,
  ): Promise<ReplyView> {
    const user = await this.create(
      userId,
      workspaceId,
      conversationId,
      content,
      'USER',
    );
    try {
      const history = await this.list(userId, workspaceId, conversationId);
      const answer = await this.llm.complete(
        history.map((message) => ({
          role: message.role,
          content: message.content,
        })),
        provider,
      );
      const assistant = await this.create(
        userId,
        workspaceId,
        conversationId,
        answer.content,
        'ASSISTANT',
        answer.provider,
      );
      return { user, assistant, provider: answer.provider };
    } catch (error) {
      await this.remove(userId, workspaceId, conversationId, user.id).catch(
        () => undefined,
      );
      throw error;
    }
  }

  async create(
    userId: string,
    workspaceId: string,
    conversationId: string,
    content: string,
    role: MessageRoleName,
    provider: LlmProvider | null = null,
  ): Promise<MessageView> {
    await this.requireConversation(userId, workspaceId, conversationId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.message.create({
          data: {
            content,
            role,
            conversationId,
            authorId: role === 'USER' ? userId : null,
            provider: role === 'ASSISTANT' ? provider : null,
          },
          select: messageSelect,
        });
        await tx.conversation.update({
          where: { id: conversationId },
          data: { updatedAt: new Date() },
        });
        return created;
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new NotFoundException('Conversation not found');
      }
      throw error;
    }
  }

  async list(
    userId: string,
    workspaceId: string,
    conversationId: string,
  ): Promise<MessageView[]> {
    await this.requireConversation(userId, workspaceId, conversationId);
    return this.prisma.message.findMany({
      where: { conversationId },
      select: messageSelect,
      orderBy: { createdAt: 'asc' },
    });
  }

  async findOne(
    userId: string,
    workspaceId: string,
    conversationId: string,
    id: string,
  ): Promise<MessageView> {
    await this.requireConversation(userId, workspaceId, conversationId);
    const message = await this.prisma.message.findFirst({
      where: { id, conversationId },
      select: messageSelect,
    });
    if (!message) {
      throw new NotFoundException('Message not found');
    }
    return message;
  }

  async update(
    userId: string,
    workspaceId: string,
    conversationId: string,
    id: string,
    content: string,
  ): Promise<MessageView> {
    await this.requireConversation(userId, workspaceId, conversationId);
    const updated = await this.prisma.message.updateMany({
      where: { id, conversationId },
      data: { content },
    });
    if (updated.count === 0) {
      throw new NotFoundException('Message not found');
    }
    return this.findOne(userId, workspaceId, conversationId, id);
  }

  async remove(
    userId: string,
    workspaceId: string,
    conversationId: string,
    id: string,
  ): Promise<void> {
    await this.requireConversation(userId, workspaceId, conversationId);
    const deleted = await this.prisma.message.deleteMany({
      where: { id, conversationId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Message not found');
    }
  }

  private async requireConversation(
    userId: string,
    workspaceId: string,
    conversationId: string,
  ): Promise<void> {
    const workspace = await this.prisma.workspace.findFirst({
      where: { id: workspaceId, ownerId: userId },
      select: { id: true },
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, workspaceId },
      select: { id: true },
    });
    if (!conversation) {
      throw new NotFoundException('Conversation not found');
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

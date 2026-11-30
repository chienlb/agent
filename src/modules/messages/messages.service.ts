import {
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { LlmService } from '../../ai/llm/application/llm.service.js';
import type { LlmProvider } from '../../ai/llm/application/providers.js';
import { ContextBuilderService } from '../../ai/context/context-builder.service.js';
import { KnowledgeService } from '../../ai/knowledge/application/knowledge.service.js';
import type { KnowledgeMatch } from '../../ai/knowledge/application/knowledge.service.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { UsageService } from '../usage/usage.service.js';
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
  private readonly logger = new Logger(MessagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmService,
    private readonly contextBuilder: ContextBuilderService,
    private readonly knowledge: KnowledgeService,
    private readonly usage: UsageService,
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
    let usageRequestId: string | undefined;
    let usageRecorded = false;
    try {
      const history = await this.list(userId, workspaceId, conversationId);
      usageRequestId = await this.usage.reserveRequest(userId);
      const sources = await this.knowledge.search(userId, workspaceId, content);
      const answer = await this.llm.complete(
        this.contextBuilder.buildChatTurns(
          history.map((message) => ({
            role: message.role,
            content: message.content,
          })),
          sources,
        ),
        provider,
      );
      await this.usage.completeRequest(
        userId,
        usageRequestId,
        answer.provider,
        answer.model,
        answer.usage,
      );
      usageRecorded = true;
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
      if (usageRequestId && !usageRecorded) {
        await this.usage.failRequest(userId, usageRequestId);
      }
      await this.removeFailedUserMessage(
        userId,
        workspaceId,
        conversationId,
        user.id,
      );
      throw error;
    }
  }

  async replyStream(
    userId: string,
    workspaceId: string,
    conversationId: string,
    content: string,
    provider?: LlmProvider,
  ): Promise<AsyncGenerator<string>> {
    const user = await this.create(
      userId,
      workspaceId,
      conversationId,
      content,
      'USER',
    );
    let usageRequestId: string | undefined;
    try {
      const history = await this.list(userId, workspaceId, conversationId);
      usageRequestId = await this.usage.reserveRequest(userId);
      const sources = await this.knowledge.search(userId, workspaceId, content);
      return this.streamPreparedReply(
        userId,
        workspaceId,
        conversationId,
        user,
        history,
        sources,
        provider,
        usageRequestId,
      );
    } catch (error) {
      if (usageRequestId) {
        await this.usage.failRequest(userId, usageRequestId);
      }
      await this.removeFailedUserMessage(
        userId,
        workspaceId,
        conversationId,
        user.id,
      );
      throw error;
    }
  }

  private async *streamPreparedReply(
    userId: string,
    workspaceId: string,
    conversationId: string,
    user: MessageView,
    history: readonly MessageView[],
    sources: readonly KnowledgeMatch[],
    requestedProvider: LlmProvider | undefined,
    usageRequestId: string,
  ): AsyncGenerator<string> {
    let responseCompleted = false;
    let usageRecorded = false;
    let provider: LlmProvider | undefined;
    let model: string | undefined;
    let answer = '';
    try {
      yield sse('start', { user });
      for await (const event of this.llm.stream(
        this.contextBuilder.buildChatTurns(
          history.map((message) => ({
            role: message.role,
            content: message.content,
          })),
          sources,
        ),
        requestedProvider,
      )) {
        if (event.type === 'provider') {
          provider = event.provider;
          model = event.model;
          yield sse('provider', { provider });
        } else if (event.type === 'usage') {
          if (!provider || !model) {
            throw new Error(
              'Language model usage was returned without a model',
            );
          }
          await this.usage.completeRequest(
            userId,
            usageRequestId,
            provider,
            model,
            event.usage,
          );
          usageRecorded = true;
        } else {
          answer += event.text;
          yield sse('delta', { text: event.text });
        }
      }

      if (!provider || answer.trim().length === 0) {
        throw new Error('Language model returned an empty reply');
      }

      const assistant = await this.create(
        userId,
        workspaceId,
        conversationId,
        answer,
        'ASSISTANT',
        provider,
      );
      responseCompleted = true;
      yield sse('done', { assistant, provider });
    } catch (error) {
      const message =
        error instanceof HttpException
          ? error.message
          : 'Language model request failed';
      yield sse('error', { message });
    } finally {
      if (!usageRecorded) {
        await this.usage.failRequest(userId, usageRequestId);
      }
      if (!responseCompleted) {
        await this.removeFailedUserMessage(
          userId,
          workspaceId,
          conversationId,
          user.id,
        );
      }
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

  private async removeFailedUserMessage(
    userId: string,
    workspaceId: string,
    conversationId: string,
    messageId: string,
  ): Promise<void> {
    try {
      await this.remove(userId, workspaceId, conversationId, messageId);
    } catch (error) {
      this.logger.error(
        `Could not remove failed user message ${messageId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2003'
  );
}

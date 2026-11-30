import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { ContextBuilderService } from '../../ai/context/context-builder.service.js';
import { KnowledgeService } from '../../ai/knowledge/application/knowledge.service.js';
import { LlmService } from '../../ai/llm/application/llm.service.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { UsageService } from '../usage/usage.service.js';
import { MessagesService } from './messages.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const workspaceId = '22222222-2222-4222-8222-222222222222';
const conversationId = '33333333-3333-4333-8333-333333333333';
const message = {
  id: '44444444-4444-4444-8444-444444444444',
  content: 'Hello',
  role: 'USER' as const,
  conversationId,
  authorId: userId,
  provider: null,
  createdAt: new Date('2026-11-29T00:00:00.000Z'),
  updatedAt: new Date('2026-11-29T00:00:00.000Z'),
};

const select = {
  id: true,
  content: true,
  role: true,
  conversationId: true,
  authorId: true,
  provider: true,
  createdAt: true,
  updatedAt: true,
};

describe('MessagesService', () => {
  const prisma = {
    $transaction: vi.fn((callback: (tx: unknown) => unknown) =>
      callback(prisma),
    ),
    workspace: { findFirst: vi.fn() },
    conversation: { findFirst: vi.fn(), update: vi.fn() },
    message: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  const llm = { complete: vi.fn(), stream: vi.fn() };
  const contextBuilder = new ContextBuilderService();
  const knowledge = { search: vi.fn() };
  const usage = {
    reserveRequest: vi.fn(),
    completeRequest: vi.fn(),
    failRequest: vi.fn(),
  };
  const service = new MessagesService(
    prisma as unknown as PrismaService,
    llm as unknown as LlmService,
    contextBuilder,
    knowledge as unknown as KnowledgeService,
    usage as unknown as UsageService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.workspace.findFirst.mockResolvedValue({ id: workspaceId });
    prisma.conversation.findFirst.mockResolvedValue({ id: conversationId });
    knowledge.search.mockResolvedValue([]);
    usage.reserveRequest.mockResolvedValue('usage-request');
    usage.completeRequest.mockResolvedValue(undefined);
    usage.failRequest.mockResolvedValue(undefined);
  });

  it('stores the caller as author when the role is USER', async () => {
    prisma.message.create.mockResolvedValue(message);

    await expect(
      service.create(userId, workspaceId, conversationId, 'Hello', 'USER'),
    ).resolves.toEqual(message);
    expect(prisma.message.create).toHaveBeenCalledWith({
      data: {
        content: 'Hello',
        role: 'USER',
        conversationId,
        authorId: userId,
        provider: null,
      },
      select,
    });
    expect(prisma.conversation.update).toHaveBeenCalledWith({
      where: { id: conversationId },
      data: { updatedAt: expect.any(Date) },
    });
  });

  it.each(['ASSISTANT', 'SYSTEM'] as const)(
    'leaves author empty when the role is %s',
    async (role) => {
      prisma.message.create.mockResolvedValue({
        ...message,
        role,
        authorId: null,
      });

      await service.create(userId, workspaceId, conversationId, 'Hello', role);

      expect(prisma.message.create).toHaveBeenCalledWith({
        data: {
          content: 'Hello',
          role,
          conversationId,
          authorId: null,
          provider: null,
        },
        select,
      });
    },
  );

  it('does not create a message in someone else’s workspace', async () => {
    prisma.workspace.findFirst.mockResolvedValue(null);

    await expect(
      service.create(userId, workspaceId, conversationId, 'Hello', 'USER'),
    ).rejects.toThrow('Workspace not found');
    expect(prisma.conversation.findFirst).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('does not create a message when the conversation is not in the workspace', async () => {
    prisma.conversation.findFirst.mockResolvedValue(null);

    await expect(
      service.create(userId, workspaceId, conversationId, 'Hello', 'USER'),
    ).rejects.toThrow('Conversation not found');
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('treats a conversation deleted during create as missing', async () => {
    prisma.message.create.mockRejectedValue({ code: 'P2003' });

    await expect(
      service.create(userId, workspaceId, conversationId, 'Hello', 'USER'),
    ).rejects.toThrow('Conversation not found');
  });

  it('lists messages in the conversation, oldest first', async () => {
    prisma.message.findMany.mockResolvedValue([message]);

    await expect(
      service.list(userId, workspaceId, conversationId),
    ).resolves.toEqual([message]);
    expect(prisma.message.findMany).toHaveBeenCalledWith({
      where: { conversationId },
      select,
      orderBy: { createdAt: 'asc' },
    });
  });

  it('does not list messages when the workspace is not owned', async () => {
    prisma.workspace.findFirst.mockResolvedValue(null);

    await expect(
      service.list(userId, workspaceId, conversationId),
    ).rejects.toThrow('Workspace not found');
    expect(prisma.message.findMany).not.toHaveBeenCalled();
  });

  it('does not list messages when the conversation is not in the workspace', async () => {
    prisma.conversation.findFirst.mockResolvedValue(null);

    await expect(
      service.list(userId, workspaceId, conversationId),
    ).rejects.toThrow('Conversation not found');
    expect(prisma.message.findMany).not.toHaveBeenCalled();
  });

  it('hides a message that is not in the conversation', async () => {
    prisma.message.findFirst.mockResolvedValue(null);

    await expect(
      service.findOne(userId, workspaceId, conversationId, message.id),
    ).rejects.toThrow('Message not found');
  });

  it('updates content and leaves role and author unchanged', async () => {
    prisma.message.updateMany.mockResolvedValue({ count: 1 });
    prisma.message.findFirst.mockResolvedValue({
      ...message,
      content: 'Updated',
    });

    await expect(
      service.update(
        userId,
        workspaceId,
        conversationId,
        message.id,
        'Updated',
      ),
    ).resolves.toMatchObject({ content: 'Updated' });
    expect(prisma.message.updateMany).toHaveBeenCalledWith({
      where: { id: message.id, conversationId },
      data: { content: 'Updated' },
    });
  });

  it('does not update a missing message', async () => {
    prisma.message.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.update(
        userId,
        workspaceId,
        conversationId,
        message.id,
        'Updated',
      ),
    ).rejects.toThrow('Message not found');
  });

  it('deletes a message in the conversation', async () => {
    prisma.message.deleteMany.mockResolvedValue({ count: 1 });

    await expect(
      service.remove(userId, workspaceId, conversationId, message.id),
    ).resolves.toBeUndefined();
    expect(prisma.message.deleteMany).toHaveBeenCalledWith({
      where: { id: message.id, conversationId },
    });
  });

  it('does not delete a missing message', async () => {
    prisma.message.deleteMany.mockResolvedValue({ count: 0 });

    await expect(
      service.remove(userId, workspaceId, conversationId, message.id),
    ).rejects.toThrow('Message not found');
  });

  it('asks the model with the conversation in created order and stores both messages', async () => {
    const prior = {
      ...message,
      id: '55555555-5555-4555-8555-555555555555',
      content: 'Be brief',
      role: 'SYSTEM' as const,
      authorId: null,
      createdAt: new Date('2026-11-28T00:00:00.000Z'),
    };
    const assistant = {
      ...message,
      id: '66666666-6666-4666-8666-666666666666',
      content: 'Hi',
      role: 'ASSISTANT' as const,
      authorId: null,
      provider: 'openai' as const,
    };
    prisma.message.create
      .mockResolvedValueOnce(message)
      .mockResolvedValueOnce(assistant);
    prisma.message.findMany.mockResolvedValue([prior, message]);
    llm.complete.mockResolvedValue({
      content: 'Hi',
      provider: 'openai',
      model: 'gpt-5.4-mini',
      usage: { inputTokens: 10, outputTokens: 3, totalTokens: 13 },
    });

    await expect(
      service.reply(userId, workspaceId, conversationId, 'Hello', 'groq'),
    ).resolves.toEqual({ user: message, assistant, provider: 'openai' });
    expect(llm.complete).toHaveBeenCalledWith(
      [
        { role: 'SYSTEM', content: 'Be brief' },
        { role: 'USER', content: 'Hello' },
      ],
      'groq',
    );
    expect(prisma.message.create).toHaveBeenNthCalledWith(2, {
      data: {
        content: 'Hi',
        role: 'ASSISTANT',
        conversationId,
        authorId: null,
        provider: 'openai',
      },
      select,
    });
    expect(prisma.conversation.update).toHaveBeenCalledTimes(2);
    expect(usage.reserveRequest).toHaveBeenCalledWith(userId);
    expect(usage.completeRequest).toHaveBeenCalledWith(
      userId,
      'usage-request',
      'openai',
      'gpt-5.4-mini',
      { inputTokens: 10, outputTokens: 3, totalTokens: 13 },
    );
  });

  it('does not call the model or keep a user message when the quota is exhausted', async () => {
    prisma.message.create.mockResolvedValue(message);
    prisma.message.deleteMany.mockResolvedValue({ count: 1 });
    usage.reserveRequest.mockRejectedValue(
      new Error('Monthly chat request limit reached'),
    );

    await expect(
      service.reply(userId, workspaceId, conversationId, 'Hello'),
    ).rejects.toThrow('Monthly chat request limit reached');

    expect(llm.complete).not.toHaveBeenCalled();
    expect(prisma.message.deleteMany).toHaveBeenCalledWith({
      where: { id: message.id, conversationId },
    });
  });

  it('adds retrieved workspace sources to the standard chat context', async () => {
    prisma.message.create.mockResolvedValue(message);
    prisma.message.findMany.mockResolvedValue([message]);
    knowledge.search.mockResolvedValue([
      {
        chunkId: 'chunk-1',
        documentId: 'document-1',
        title: 'Architecture',
        ordinal: 0,
        content: 'The service stores vectors in pgvector.',
        similarity: 0.81,
      },
    ]);
    llm.complete.mockResolvedValue({
      content: 'It uses pgvector.',
      provider: 'openai',
      model: 'gpt-5.4-mini',
      usage: null,
    });

    await service.reply(
      userId,
      workspaceId,
      conversationId,
      'Where are vectors stored?',
    );

    expect(knowledge.search).toHaveBeenCalledWith(
      userId,
      workspaceId,
      'Where are vectors stored?',
    );
    expect(llm.complete).toHaveBeenCalledWith(
      [
        {
          role: 'SYSTEM',
          content: expect.stringContaining(
            '"label":"[S1]","title":"Architecture","chunk":1,"content":"The service stores vectors in pgvector."',
          ),
        },
        { role: 'USER', content: 'Hello' },
      ],
      undefined,
    );
  });

  it('rejects an exhausted streaming quota before opening the stream', async () => {
    prisma.message.create.mockResolvedValue(message);
    prisma.message.deleteMany.mockResolvedValue({ count: 1 });
    usage.reserveRequest.mockRejectedValue(
      new HttpException('Monthly chat request limit reached', 429),
    );

    await expect(
      service.replyStream(userId, workspaceId, conversationId, 'Hello'),
    ).rejects.toMatchObject({ status: 429 });

    expect(llm.stream).not.toHaveBeenCalled();
    expect(prisma.message.deleteMany).toHaveBeenCalledWith({
      where: { id: message.id, conversationId },
    });
  });

  it('does not call the model for someone else’s workspace', async () => {
    prisma.workspace.findFirst.mockResolvedValue(null);

    await expect(
      service.reply(userId, workspaceId, conversationId, 'Hello'),
    ).rejects.toThrow('Workspace not found');
    expect(llm.complete).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('does not call the model when the conversation is not in the workspace', async () => {
    prisma.conversation.findFirst.mockResolvedValue(null);

    await expect(
      service.reply(userId, workspaceId, conversationId, 'Hello'),
    ).rejects.toThrow('Conversation not found');
    expect(llm.complete).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('streams provider events and persists the completed assistant response', async () => {
    const assistant = {
      ...message,
      id: '66666666-6666-4666-8666-666666666666',
      content: 'Hello streamed',
      role: 'ASSISTANT' as const,
      authorId: null,
      provider: 'openai' as const,
    };
    prisma.message.create
      .mockResolvedValueOnce(message)
      .mockResolvedValueOnce(assistant);
    prisma.message.findMany.mockResolvedValue([message]);
    knowledge.search.mockResolvedValue([
      {
        chunkId: 'chunk-1',
        documentId: 'document-1',
        title: 'Architecture',
        ordinal: 0,
        content: 'The service stores vectors in pgvector.',
        similarity: 0.81,
      },
    ]);
    llm.stream.mockImplementation(async function* () {
      yield {
        type: 'provider',
        provider: 'openai',
        model: 'gpt-5.4-mini',
      };
      yield { type: 'delta', text: 'Hello ' };
      yield { type: 'delta', text: 'streamed' };
      yield {
        type: 'usage',
        usage: { inputTokens: 10, outputTokens: 3, totalTokens: 13 },
      };
    });

    const events = await service.replyStream(
      userId,
      workspaceId,
      conversationId,
      'Hi',
    );
    const output = [];
    for await (const event of events) output.push(event);

    expect(output[0]).toContain('event: start');
    expect(output.some((event) => event.includes('event: provider'))).toBe(
      true,
    );
    expect(output.some((event) => event.includes('"text":"Hello "'))).toBe(
      true,
    );
    expect(output.at(-1)).toContain('event: done');
    expect(llm.stream).toHaveBeenCalledWith(
      [
        {
          role: 'SYSTEM',
          content: expect.stringContaining(
            '"label":"[S1]","title":"Architecture","chunk":1',
          ),
        },
        { role: 'USER', content: 'Hello' },
      ],
      undefined,
    );
    expect(prisma.message.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          content: 'Hello streamed',
          role: 'ASSISTANT',
          provider: 'openai',
        }),
      }),
    );
    expect(prisma.message.deleteMany).not.toHaveBeenCalled();
    expect(usage.completeRequest).toHaveBeenCalledWith(
      userId,
      'usage-request',
      'openai',
      'gpt-5.4-mini',
      { inputTokens: 10, outputTokens: 3, totalTokens: 13 },
    );
  });

  it('sends a safe stream error and removes the pending user message', async () => {
    prisma.message.create.mockResolvedValue(message);
    prisma.message.findMany.mockResolvedValue([message]);
    prisma.message.deleteMany.mockResolvedValue({ count: 1 });
    llm.stream.mockImplementation(async function* () {
      yield {
        type: 'provider',
        provider: 'openai',
        model: 'gpt-5.4-mini',
      };
      throw new ServiceUnavailableException('Language model unavailable');
    });

    const events = await service.replyStream(
      userId,
      workspaceId,
      conversationId,
      'Hi',
    );
    const output = [];
    for await (const event of events) output.push(event);

    expect(output.at(-1)).toContain('event: error');
    expect(output.at(-1)).toContain('Language model unavailable');
    expect(prisma.message.deleteMany).toHaveBeenCalledWith({
      where: { id: message.id, conversationId },
    });
    expect(usage.failRequest).toHaveBeenCalledWith(userId, 'usage-request');
  });

  it('removes the user message when the model does not answer', async () => {
    prisma.message.create.mockResolvedValue(message);
    prisma.message.findMany.mockResolvedValue([message]);
    llm.complete.mockRejectedValue(
      new ServiceUnavailableException('Language model is not configured'),
    );
    prisma.message.deleteMany.mockResolvedValue({ count: 1 });

    await expect(
      service.reply(userId, workspaceId, conversationId, 'Hello'),
    ).rejects.toThrow('Language model is not configured');
    expect(prisma.message.create).toHaveBeenCalledTimes(1);
    expect(usage.failRequest).toHaveBeenCalledWith(userId, 'usage-request');
    expect(prisma.message.deleteMany).toHaveBeenCalledWith({
      where: { id: message.id, conversationId },
    });
  });
});

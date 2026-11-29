import { PrismaService } from '../../infrastructure/database/prisma.service.js';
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
  createdAt: new Date('2026-11-29T00:00:00.000Z'),
  updatedAt: new Date('2026-11-29T00:00:00.000Z'),
};

const select = {
  id: true,
  content: true,
  role: true,
  conversationId: true,
  authorId: true,
  createdAt: true,
  updatedAt: true,
};

describe('MessagesService', () => {
  const prisma = {
    workspace: { findFirst: vi.fn() },
    conversation: { findFirst: vi.fn() },
    message: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  const service = new MessagesService(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.workspace.findFirst.mockResolvedValue({ id: workspaceId });
    prisma.conversation.findFirst.mockResolvedValue({ id: conversationId });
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
      },
      select,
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
      service.update(userId, workspaceId, conversationId, message.id, 'Updated'),
    ).resolves.toMatchObject({ content: 'Updated' });
    expect(prisma.message.updateMany).toHaveBeenCalledWith({
      where: { id: message.id, conversationId },
      data: { content: 'Updated' },
    });
  });

  it('does not update a missing message', async () => {
    prisma.message.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.update(userId, workspaceId, conversationId, message.id, 'Updated'),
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
});

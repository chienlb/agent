import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ConversationsService } from './conversations.service.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const workspaceId = '22222222-2222-4222-8222-222222222222';
const conversation = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Planning',
  workspaceId,
  createdAt: new Date('2026-11-29T00:00:00.000Z'),
  updatedAt: new Date('2026-11-29T00:00:00.000Z'),
};

describe('ConversationsService', () => {
  const prisma = {
    workspace: { findFirst: vi.fn() },
    conversation: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  const service = new ConversationsService(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.workspace.findFirst.mockResolvedValue({ id: workspaceId });
  });

  it('creates a conversation in a workspace the caller owns', async () => {
    prisma.conversation.create.mockResolvedValue(conversation);

    await expect(service.create(ownerId, workspaceId, 'Planning')).resolves.toEqual(
      conversation,
    );
    expect(prisma.conversation.create).toHaveBeenCalledWith({
      data: { name: 'Planning', workspaceId },
      select: {
        id: true,
        name: true,
        workspaceId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  it('does not create a conversation in someone else’s workspace', async () => {
    prisma.workspace.findFirst.mockResolvedValue(null);

    await expect(service.create(ownerId, workspaceId, 'Planning')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.conversation.create).not.toHaveBeenCalled();
  });

  it('treats a workspace deleted during create as missing', async () => {
    prisma.conversation.create.mockRejectedValue({ code: 'P2003' });

    await expect(service.create(ownerId, workspaceId, 'Planning')).rejects.toThrow(
      'Workspace not found',
    );
  });

  it('lists conversations in the caller’s workspace, recently updated first', async () => {
    prisma.conversation.findMany.mockResolvedValue([conversation]);

    await expect(service.list(ownerId, workspaceId)).resolves.toEqual([conversation]);
    expect(prisma.conversation.findMany).toHaveBeenCalledWith({
      where: { workspaceId },
      select: {
        id: true,
        name: true,
        workspaceId: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: 'desc' },
    });
  });

  it('does not list conversations when the workspace is not owned', async () => {
    prisma.workspace.findFirst.mockResolvedValue(null);

    await expect(service.list(ownerId, workspaceId)).rejects.toThrow(
      'Workspace not found',
    );
    expect(prisma.conversation.findMany).not.toHaveBeenCalled();
  });

  it('hides a conversation that is not in the workspace', async () => {
    prisma.conversation.findFirst.mockResolvedValue(null);

    await expect(
      service.findOne(ownerId, workspaceId, conversation.id),
    ).rejects.toThrow('Conversation not found');
  });

  it('renames a conversation in the caller’s workspace', async () => {
    prisma.conversation.updateMany.mockResolvedValue({ count: 1 });
    prisma.conversation.findFirst.mockResolvedValue({
      ...conversation,
      name: 'Renamed',
    });

    await expect(
      service.update(ownerId, workspaceId, conversation.id, 'Renamed'),
    ).resolves.toMatchObject({ name: 'Renamed' });
    expect(prisma.conversation.updateMany).toHaveBeenCalledWith({
      where: { id: conversation.id, workspaceId },
      data: { name: 'Renamed' },
    });
  });

  it('does not rename a missing conversation', async () => {
    prisma.conversation.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.update(ownerId, workspaceId, conversation.id, 'Renamed'),
    ).rejects.toThrow('Conversation not found');
  });

  it('deletes a conversation in the caller’s workspace', async () => {
    prisma.conversation.deleteMany.mockResolvedValue({ count: 1 });

    await expect(
      service.remove(ownerId, workspaceId, conversation.id),
    ).resolves.toBeUndefined();
  });

  it('does not delete a missing conversation', async () => {
    prisma.conversation.deleteMany.mockResolvedValue({ count: 0 });

    await expect(
      service.remove(ownerId, workspaceId, conversation.id),
    ).rejects.toThrow('Conversation not found');
  });
});

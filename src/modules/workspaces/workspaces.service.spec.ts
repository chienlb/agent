import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { WorkspacesService } from './workspaces.service.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const workspace = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Trace',
  createdAt: new Date('2026-11-29T00:00:00.000Z'),
  updatedAt: new Date('2026-11-29T00:00:00.000Z'),
};

describe('WorkspacesService', () => {
  const prisma = {
    workspace: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  const service = new WorkspacesService(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a workspace owned by the caller', async () => {
    prisma.workspace.create.mockResolvedValue(workspace);

    await expect(service.create(ownerId, 'Trace')).resolves.toEqual(workspace);

    expect(prisma.workspace.create).toHaveBeenCalledWith({
      data: { name: 'Trace', ownerId },
      select: {
        id: true,
        name: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  it('lists only the caller’s workspaces', async () => {
    prisma.workspace.findMany.mockResolvedValue([workspace]);

    await expect(service.list(ownerId)).resolves.toEqual([workspace]);

    expect(prisma.workspace.findMany).toHaveBeenCalledWith({
      where: { ownerId },
      select: {
        id: true,
        name: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('hides a workspace the caller does not own', async () => {
    prisma.workspace.findFirst.mockResolvedValue(null);

    await expect(service.findOne(ownerId, workspace.id)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.workspace.findFirst).toHaveBeenCalledWith({
      where: { id: workspace.id, ownerId },
      select: {
        id: true,
        name: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  it('renames only a workspace the caller owns', async () => {
    prisma.workspace.updateMany.mockResolvedValue({ count: 1 });
    prisma.workspace.findFirst.mockResolvedValue({ ...workspace, name: 'Renamed' });

    await expect(service.update(ownerId, workspace.id, 'Renamed')).resolves.toMatchObject({
      name: 'Renamed',
    });
    expect(prisma.workspace.updateMany).toHaveBeenCalledWith({
      where: { id: workspace.id, ownerId },
      data: { name: 'Renamed' },
    });
  });

  it('does not rename a missing workspace', async () => {
    prisma.workspace.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.update(ownerId, workspace.id, 'Renamed')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.workspace.findFirst).not.toHaveBeenCalled();
  });

  it('deletes only a workspace the caller owns', async () => {
    prisma.workspace.deleteMany.mockResolvedValue({ count: 1 });

    await expect(service.remove(ownerId, workspace.id)).resolves.toBeUndefined();
    expect(prisma.workspace.deleteMany).toHaveBeenCalledWith({
      where: { id: workspace.id, ownerId },
    });
  });

  it('does not delete a missing workspace', async () => {
    prisma.workspace.deleteMany.mockResolvedValue({ count: 0 });

    await expect(service.remove(ownerId, workspace.id)).rejects.toThrow(
      NotFoundException,
    );
  });
});

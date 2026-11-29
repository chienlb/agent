import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

const workspaceSelect = {
  id: true,
  name: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type WorkspaceView = {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  create(ownerId: string, name: string): Promise<WorkspaceView> {
    return this.prisma.workspace.create({
      data: { name, ownerId },
      select: workspaceSelect,
    });
  }

  list(ownerId: string): Promise<WorkspaceView[]> {
    return this.prisma.workspace.findMany({
      where: { ownerId },
      select: workspaceSelect,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(ownerId: string, id: string): Promise<WorkspaceView> {
    const workspace = await this.prisma.workspace.findFirst({
      where: { id, ownerId },
      select: workspaceSelect,
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }
    return workspace;
  }

  async update(ownerId: string, id: string, name: string): Promise<WorkspaceView> {
    const updated = await this.prisma.workspace.updateMany({
      where: { id, ownerId },
      data: { name },
    });
    if (updated.count === 0) {
      throw new NotFoundException('Workspace not found');
    }
    return this.findOne(ownerId, id);
  }

  async remove(ownerId: string, id: string): Promise<void> {
    const deleted = await this.prisma.workspace.deleteMany({
      where: { id, ownerId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Workspace not found');
    }
  }
}

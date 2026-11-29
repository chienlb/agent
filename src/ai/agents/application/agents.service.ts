import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import { LlmService } from '../../llm/application/llm.service.js';
import type { LlmProvider } from '../../llm/application/providers.js';

const select = { id: true, name: true, systemPrompt: true, provider: true, createdAt: true, updatedAt: true } as const;

@Injectable()
export class AgentsService {
  constructor(private readonly prisma: PrismaService, private readonly llm: LlmService) {}

  create(ownerId: string, input: { name: string; systemPrompt: string; provider: LlmProvider }) {
    return this.prisma.agent.create({ data: { ownerId, ...input }, select });
  }

  list(ownerId: string) {
    return this.prisma.agent.findMany({ where: { ownerId }, select, orderBy: { createdAt: 'desc' } });
  }

  async findOne(ownerId: string, id: string) {
    const agent = await this.prisma.agent.findFirst({ where: { id, ownerId }, select });
    if (!agent) throw new NotFoundException('Agent not found');
    return agent;
  }

  async run(ownerId: string, id: string, content: string) {
    const agent = await this.findOne(ownerId, id);
    return this.llm.complete([{ role: 'SYSTEM', content: agent.systemPrompt }, { role: 'USER', content }], agent.provider);
  }
}

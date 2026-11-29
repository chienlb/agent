import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import type { LlmProvider } from '../../llm/application/providers.js';
import { isAgentModel } from '../../llm/application/agent-models.js';
import { llmProviderModel } from '../../llm/application/providers.js';

const select = { id: true, name: true, systemPrompt: true, provider: true, model: true, allowedTools: true, createdAt: true, updatedAt: true } as const;

@Injectable()
export class AgentsService {
  constructor(private readonly prisma: PrismaService) {}

  create(ownerId: string, input: { name: string; systemPrompt: string; provider: LlmProvider; model?: string; allowedTools: string[] }) {
    const model = input.model ?? llmProviderModel[input.provider];
    if (!isAgentModel(input.provider, model)) throw new BadRequestException('Model is not available for this provider');
    return this.prisma.agent.create({ data: { ownerId, ...input, model }, select });
  }

  list(ownerId: string) {
    return this.prisma.agent.findMany({ where: { ownerId }, select, orderBy: { createdAt: 'desc' } });
  }

  async findOne(ownerId: string, id: string) {
    const agent = await this.prisma.agent.findFirst({ where: { id, ownerId }, select });
    if (!agent) throw new NotFoundException('Agent not found');
    return agent;
  }

  async listRuns(ownerId: string, id: string) {
    await this.findOne(ownerId, id);
    return this.prisma.agentRun.findMany({ where: { agentId: id, agent: { ownerId } }, include: { steps: { orderBy: { sequence: 'asc' } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50 });
  }
}

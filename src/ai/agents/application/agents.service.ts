import { HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import { LlmService } from '../../llm/application/llm.service.js';
import type { LlmProvider } from '../../llm/application/providers.js';

const select = { id: true, name: true, systemPrompt: true, provider: true, createdAt: true, updatedAt: true } as const;

@Injectable()
export class AgentsService {
  private readonly logger = new Logger(AgentsService.name);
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
    const run = await this.prisma.agentRun.create({ data: { agentId: id, input: content, provider: agent.provider, steps: { create: { sequence: 1, kind: 'MODEL_CALL' } } } });
    let answer: Awaited<ReturnType<LlmService['complete']>>;
    try {
      answer = await this.llm.complete([{ role: 'SYSTEM', content: agent.systemPrompt }, { role: 'USER', content }], agent.provider);
    } catch (error) {
      const message = error instanceof HttpException && error.getStatus() < 500 ? error.message : 'Language model request failed';
      try {
        const completedAt = new Date();
        await this.prisma.agentRun.update({ where: { id: run.id }, data: { status: 'FAILED', error: message, completedAt, steps: { update: { where: { runId_sequence: { runId: run.id, sequence: 1 } }, data: { status: 'FAILED', error: message, completedAt } } } } });
      } catch (recordError) {
        this.logger.error('Could not record failed agent run', recordError);
      }
      throw error;
    }
    const completedAt = new Date();
    await this.prisma.agentRun.update({ where: { id: run.id }, data: { status: 'COMPLETED', output: answer.content, completedAt, steps: { update: { where: { runId_sequence: { runId: run.id, sequence: 1 } }, data: { status: 'COMPLETED', completedAt } } } } });
    return answer;
  }

  async listRuns(ownerId: string, id: string) {
    await this.findOne(ownerId, id);
    return this.prisma.agentRun.findMany({ where: { agentId: id, agent: { ownerId } }, include: { steps: { orderBy: { sequence: 'asc' } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50 });
  }
}

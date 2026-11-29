import { BadRequestException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import type { LlmProvider } from '../../llm/application/providers.js';
import { AgentRuntimeService } from '../../runtime/agent-runtime.service.js';
import { isAgentModel } from '../../llm/application/agent-models.js';
import { llmProviderModel } from '../../llm/application/providers.js';

const select = { id: true, name: true, systemPrompt: true, provider: true, model: true, allowedTools: true, createdAt: true, updatedAt: true } as const;

@Injectable()
export class AgentsService {
  private readonly logger = new Logger(AgentsService.name);
  constructor(private readonly prisma: PrismaService, private readonly runtime: AgentRuntimeService) {}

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

  async run(ownerId: string, id: string, content: string) {
    const agent = await this.findOne(ownerId, id);
    const run = await this.prisma.agentRun.create({ data: { agentId: id, input: content, provider: agent.provider, steps: { create: { sequence: 1, kind: 'MODEL_CALL' } } } });
    let answer: { content: string; provider: LlmProvider };
    let toolSteps: { sequence: number; kind: string; input: string; output: string | null; error: string | null; status: 'COMPLETED' | 'FAILED'; completedAt: Date }[] = [];
    try {
      const result = await this.runtime.run({ prompt: content, instructions: agent.systemPrompt, provider: agent.provider, model: agent.model ?? llmProviderModel[agent.provider], tools: agent.allowedTools, userId: ownerId });
      toolSteps = result.toolResults.map((tool, index) => ({ sequence: index + 2, kind: `TOOL:${tool.toolName}`, input: JSON.stringify(tool.input ?? null), output: tool.output === undefined ? null : JSON.stringify(tool.output), error: tool.error ? 'Tool failed' : null, status: tool.error ? 'FAILED' : 'COMPLETED', completedAt: new Date() }));
      answer = { content: result.text, provider: agent.provider };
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
    await this.prisma.agentRun.update({ where: { id: run.id }, data: { status: 'COMPLETED', output: answer.content, completedAt, steps: { update: { where: { runId_sequence: { runId: run.id, sequence: 1 } }, data: { status: 'COMPLETED', completedAt } }, ...(toolSteps.length ? { create: toolSteps } : {}) } } });
    return answer;
  }

  async listRuns(ownerId: string, id: string) {
    await this.findOne(ownerId, id);
    return this.prisma.agentRun.findMany({ where: { agentId: id, agent: { ownerId } }, include: { steps: { orderBy: { sequence: 'asc' } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50 });
  }
}

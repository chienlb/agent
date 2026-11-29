import { BadGatewayException, ConflictException, HttpException, Injectable, Logger, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import type { UIMessageChunk } from 'ai';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import { llmProviderModel } from '../../llm/application/providers.js';
import { AgentRuntimeService } from '../../runtime/agent-runtime.service.js';
import { IncompleteAgentAnswerError } from '../../runtime/agent-runtime.service.js';
import { AiBudgetExceededError, AiModelError } from '@nestjs/ai';

@Injectable()
export class AgentExecutionService implements OnModuleDestroy {
  private readonly logger = new Logger(AgentExecutionService.name);
  private readonly running = new Map<string, AbortController>();
  constructor(private readonly db: PrismaService, private readonly runtime: AgentRuntimeService) {}

  async start(ownerId: string, agentId: string, input: string) {
    const agent = await this.db.agent.findFirst({ where: { id: agentId, ownerId } });
    if (!agent) throw new NotFoundException('Agent not found');
    const run = await this.db.agentRun.create({ data: { agentId, input, provider: agent.provider, steps: { create: { sequence: 1, kind: 'MODEL_CALL' } } } });
    const controller = new AbortController();
    this.running.set(run.id, controller);
    void this.execute(run.id, ownerId, agent, input, controller).catch((error) => this.logger.error('Agent run could not be finalized', error));
    return { id: run.id, status: run.status };
  }

  async get(ownerId: string, agentId: string, runId: string) {
    const run = await this.db.agentRun.findFirst({ where: { id: runId, agentId, agent: { ownerId } }, include: { steps: { orderBy: { sequence: 'asc' } } } });
    if (!run) throw new NotFoundException('Run not found');
    return run;
  }

  async runAndWait(ownerId: string, agentId: string, input: string) {
    const started = await this.start(ownerId, agentId, input);
    const deadline = Date.now() + 130000;
    while (Date.now() < deadline) {
      const run = await this.get(ownerId, agentId, started.id);
      if (run.status === 'COMPLETED') return { content: run.output, provider: run.provider };
      if (run.status === 'CANCELLED') throw new ConflictException('Run was cancelled');
      if (run.status === 'FAILED') throw new BadGatewayException(run.error ?? 'Agent run failed');
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new BadGatewayException('Agent run did not finish in time');
  }

  async cancel(ownerId: string, agentId: string, runId: string) {
    const at = new Date();
    const changed = await this.db.$transaction(async (tx) => {
      const updated = await tx.agentRun.updateMany({ where: { id: runId, agentId, agent: { ownerId }, status: 'RUNNING' }, data: { status: 'CANCELLED', completedAt: at } });
      if (updated.count) await tx.agentRunStep.updateMany({ where: { runId, status: 'RUNNING' }, data: { status: 'CANCELLED', completedAt: at } });
      return updated.count;
    });
    if (!changed) {
      const run = await this.get(ownerId, agentId, runId);
      if (run.status !== 'CANCELLED') throw new ConflictException('Run has already finished');
    }
    this.running.get(runId)?.abort();
    return this.get(ownerId, agentId, runId);
  }

  onModuleDestroy() { for (const controller of this.running.values()) controller.abort(); }

  private async execute(runId: string, ownerId: string, agent: { id: string; systemPrompt: string; provider: keyof typeof llmProviderModel; model: string | null; allowedTools: string[] }, input: string, controller: AbortController) {
    let sequence = 1;
    let modelStep = 1;
    let lastModelStep = 1;
    const toolSteps = new Map<string, number>();
    let polling = false;
    const poll = setInterval(() => {
      if (polling) return;
      polling = true;
      void this.db.agentRun.findUnique({ where: { id: runId }, select: { status: true } }).then((run) => { if (!run || run.status !== 'RUNNING') controller.abort(); }).catch(() => controller.abort()).finally(() => { polling = false; });
    }, 1000);
    const onEvent = async (event: UIMessageChunk) => {
      if (controller.signal.aborted) return;
      if (!['start-step', 'tool-input-available', 'tool-input-error', 'tool-output-available', 'tool-output-error', 'finish-step'].includes(event.type)) return;
      await this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM "AgentRun" WHERE id = ${runId}::uuid FOR UPDATE`;
      if (rows[0]?.status !== 'RUNNING') { controller.abort(); return; }
      if (event.type === 'start-step' && modelStep === 0) {
        modelStep = ++sequence;
        lastModelStep = modelStep;
        await tx.agentRunStep.create({ data: { runId, sequence: modelStep, kind: 'MODEL_CALL' } });
      } else if (event.type === 'tool-input-available' || event.type === 'tool-input-error') {
        await tx.agentRunStep.updateMany({ where: { runId, sequence: modelStep, status: 'RUNNING' }, data: { status: 'COMPLETED', completedAt: new Date() } });
        const step = ++sequence;
        toolSteps.set(event.toolCallId, step);
        await tx.agentRunStep.create({ data: { runId, sequence: step, kind: `TOOL:${event.toolName}`, input: JSON.stringify(event.input ?? null), ...(event.type === 'tool-input-error' ? { status: 'FAILED', error: 'Invalid tool input', completedAt: new Date() } : {}) } });
      } else if (event.type === 'tool-output-available' || event.type === 'tool-output-error') {
        const step = toolSteps.get(event.toolCallId);
        if (step) await tx.agentRunStep.updateMany({ where: { runId, sequence: step, status: 'RUNNING' }, data: { status: event.type === 'tool-output-error' ? 'FAILED' : 'COMPLETED', output: event.type === 'tool-output-available' ? JSON.stringify(event.output ?? null) : null, error: event.type === 'tool-output-error' ? 'Tool failed' : null, completedAt: new Date() } });
      } else if (event.type === 'finish-step') {
        await tx.agentRunStep.updateMany({ where: { runId, sequence: modelStep, status: 'RUNNING' }, data: { status: 'COMPLETED', completedAt: new Date() } });
        modelStep = 0;
      }
      });
    };
    try {
      const result = await this.runtime.run({ prompt: input, instructions: agent.systemPrompt, provider: agent.provider, model: agent.model ?? llmProviderModel[agent.provider], tools: agent.allowedTools, userId: ownerId, signal: controller.signal, onEvent });
      const at = new Date();
      await this.db.$transaction(async (tx) => {
        const updated = await tx.agentRun.updateMany({ where: { id: runId, status: 'RUNNING' }, data: { status: 'COMPLETED', output: result.text, completedAt: at } });
        if (updated.count) await tx.agentRunStep.updateMany({ where: { runId, status: 'RUNNING' }, data: { status: 'COMPLETED', completedAt: at } });
      });
    } catch (error) {
      const at = new Date();
      const message = describeFailure(error);
      await this.db.$transaction(async (tx) => {
        const updated = await tx.agentRun.updateMany({ where: { id: runId, status: 'RUNNING' }, data: { status: 'FAILED', error: message, completedAt: at } });
        if (updated.count) await tx.agentRunStep.updateMany({ where: { runId, status: 'RUNNING' }, data: { status: 'FAILED', error: message, completedAt: at } });
        if (updated.count && error instanceof IncompleteAgentAnswerError) await tx.agentRunStep.updateMany({ where: { runId, sequence: lastModelStep, kind: 'MODEL_CALL', status: 'COMPLETED' }, data: { status: 'FAILED', error: message, completedAt: at } });
      });
      if (!controller.signal.aborted) this.logger.warn(`Agent run ${runId} failed (${agent.provider}/${agent.model ?? llmProviderModel[agent.provider]}, type=${error instanceof Error ? error.constructor.name : 'unknown'}): ${message}`);
    } finally { clearInterval(poll); this.running.delete(runId); }
  }
}

function describeFailure(error: unknown): string {
  if (error instanceof AiBudgetExceededError) return `Agent budget exceeded (tokens=${error.usage.totalTokens}, estimatedCost=${error.cost ?? 'unknown'})`;
  if (error instanceof AiModelError) {
    const cause = error.attempts.at(-1)?.error;
    const status = typeof cause === 'object' && cause !== null && 'statusCode' in cause && typeof cause.statusCode === 'number' ? cause.statusCode : undefined;
    return `Model request failed (attempts=${error.attempts.length}${status === undefined ? '' : `, providerStatus=${status}`})`;
  }
  if (error instanceof HttpException) return error.message;
  return 'Agent run failed (unexpected error)';
}

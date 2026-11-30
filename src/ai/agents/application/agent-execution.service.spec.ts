import { ConflictException, NotFoundException } from '@nestjs/common';
import { AgentExecutionService } from './agent-execution.service.js';
import { IncompleteAgentAnswerError } from '../../runtime/agent-runtime.service.js';
import type { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import type { AgentRuntimeService } from '../../runtime/agent-runtime.service.js';

describe('AgentExecutionService', () => {
  const agent = {
    id: 'agent',
    provider: 'groq',
    model: 'openai/gpt-oss-120b',
    allowedTools: [],
    systemPrompt: 'Help',
  };
  const db = {
    agent: { findFirst: vi.fn() },
    agentRun: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    agentRunStep: { create: vi.fn(), updateMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  const runtime = { run: vi.fn() };
  let service: AgentExecutionService;
  beforeEach(() => {
    vi.resetAllMocks();
    db.$transaction.mockImplementation(async (fn) => fn(db));
    db.$queryRaw.mockResolvedValue([{ status: 'RUNNING' }]);
    db.agentRun.updateMany.mockResolvedValue({ count: 1 });
    db.agentRun.findMany.mockResolvedValue([]);
    db.agentRunStep.updateMany.mockResolvedValue({ count: 1 });
    service = new AgentExecutionService(
      db as unknown as PrismaService,
      runtime as unknown as AgentRuntimeService,
    );
  });

  it('marks stale persisted runs and their active steps failed during bootstrap', async () => {
    db.agentRun.findMany.mockResolvedValue([{ id: 'stale-run' }]);

    await service.onApplicationBootstrap();

    expect(db.agentRun.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        status: 'RUNNING',
        OR: expect.any(Array),
      }),
      select: { id: true },
    });
    expect(db.agentRun.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        id: 'stale-run',
        status: 'RUNNING',
        OR: expect.any(Array),
      }),
      data: expect.objectContaining({
        status: 'FAILED',
        error: 'Agent run interrupted because the server restarted',
        completedAt: expect.any(Date),
      }),
    });
    expect(db.agentRunStep.updateMany).toHaveBeenCalledWith({
      where: { runId: 'stale-run', status: 'RUNNING' },
      data: expect.objectContaining({
        status: 'FAILED',
        error: 'Agent run interrupted because the server restarted',
      }),
    });
    await service.onModuleDestroy();
  });

  it('starts a run and persists model and tool events before completion', async () => {
    db.agent.findFirst.mockResolvedValue(agent);
    db.agentRun.create.mockResolvedValue({ id: 'run', status: 'RUNNING' });
    let finish!: (value: { text: string }) => void;
    runtime.run.mockImplementation(async ({ onEvent }) => {
      await onEvent({
        type: 'tool-input-available',
        toolCallId: 'call',
        toolName: 'current_time',
        input: {},
      });
      await onEvent({
        type: 'tool-output-available',
        toolCallId: 'call',
        output: { utc: 'now' },
      });
      await onEvent({ type: 'finish-step' });
      await onEvent({ type: 'start-step' });
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    await expect(service.start('owner', 'agent', 'Time?')).resolves.toEqual({
      id: 'run',
      status: 'RUNNING',
    });
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    expect(db.agentRunStep.create).toHaveBeenCalledWith({
      data: {
        runId: 'run',
        sequence: 2,
        kind: 'TOOL:current_time',
        input: '{}',
      },
    });
    expect(db.agentRunStep.create).toHaveBeenCalledWith({
      data: { runId: 'run', sequence: 3, kind: 'MODEL_CALL' },
    });
    expect(db.agentRunStep.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { runId: 'run', sequence: 2, status: 'RUNNING' },
        data: expect.objectContaining({
          output: '{"utc":"now"}',
          status: 'COMPLETED',
        }),
      }),
    );
    finish({ text: 'Done' });
    await vi.waitFor(() =>
      expect(db.agentRun.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'run', status: 'RUNNING' },
          data: expect.objectContaining({
            status: 'COMPLETED',
            output: 'Done',
          }),
        }),
      ),
    );
  });

  it('returns 404 when the agent belongs to another user', async () => {
    db.agent.findFirst.mockResolvedValue(null);
    await expect(service.start('other', 'agent', 'Hi')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(db.agentRun.create).not.toHaveBeenCalled();
  });

  it('cancels only a running run owned by the caller', async () => {
    db.agentRun.findFirst.mockResolvedValue({ id: 'run', status: 'CANCELLED' });
    await service.cancel('owner', 'agent', 'run');
    expect(db.agentRun.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'run',
          agentId: 'agent',
          agent: { ownerId: 'owner' },
          status: 'RUNNING',
        },
        data: expect.objectContaining({ status: 'CANCELLED' }),
      }),
    );
    expect(db.agentRunStep.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { runId: 'run', status: 'RUNNING' },
        data: expect.objectContaining({ status: 'CANCELLED' }),
      }),
    );
  });

  it('does not cancel a completed run', async () => {
    db.agentRun.updateMany.mockResolvedValue({ count: 0 });
    db.agentRun.findFirst.mockResolvedValue({ status: 'COMPLETED' });
    await expect(
      service.cancel('owner', 'agent', 'run'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.agentRunStep.updateMany).not.toHaveBeenCalled();
  });

  it('does not expose another user’s run', async () => {
    db.agentRun.findFirst.mockResolvedValue(null);
    await expect(service.get('other', 'agent', 'run')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(db.agentRun.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'run', agentId: 'agent', agent: { ownerId: 'other' } },
      }),
    );
  });

  it('records a failed run and active steps without exposing provider errors', async () => {
    db.agent.findFirst.mockResolvedValue(agent);
    db.agentRun.create.mockResolvedValue({ id: 'run', status: 'RUNNING' });
    runtime.run.mockRejectedValue(new Error('provider secret'));
    await service.start('owner', 'agent', 'Hi');
    await vi.waitFor(() =>
      expect(db.agentRun.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'run', status: 'RUNNING' },
          data: expect.objectContaining({
            status: 'FAILED',
            error: 'Agent run failed (unexpected error)',
          }),
        }),
      ),
    );
    expect(db.agentRunStep.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED' }),
      }),
    );
  });

  it('marks a finished model step failed when its response was truncated', async () => {
    db.agent.findFirst.mockResolvedValue(agent);
    db.agentRun.create.mockResolvedValue({ id: 'run', status: 'RUNNING' });
    runtime.run.mockRejectedValue(
      new IncompleteAgentAnswerError('length', 1024, 1),
    );
    await service.start('owner', 'agent', 'Hi');
    await vi.waitFor(() =>
      expect(db.agentRunStep.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            runId: 'run',
            sequence: 1,
            kind: 'MODEL_CALL',
            status: 'COMPLETED',
          },
          data: expect.objectContaining({
            status: 'FAILED',
            error: expect.stringContaining('finishReason=length'),
          }),
        }),
      ),
    );
  });
});

import { NotFoundException } from '@nestjs/common';
import { AgentsService } from './agents.service.js';
import type { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import type { LlmService } from '../../llm/application/llm.service.js';

describe('AgentsService', () => {
  const agent = { id: 'agent', name: 'Assistant', systemPrompt: 'Be helpful', provider: 'openai' as const, createdAt: new Date(), updatedAt: new Date() };
  const db = { agent: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() }, agentRun: { create: vi.fn(), update: vi.fn(), findMany: vi.fn() } };
  const llm = { complete: vi.fn() };
  const service = new AgentsService(db as unknown as PrismaService, llm as unknown as LlmService);

  beforeEach(() => { vi.resetAllMocks(); db.agentRun.create.mockResolvedValue({ id: 'run' }); });

  it('creates agents under the caller', async () => {
    db.agent.create.mockResolvedValue(agent);
    await service.create('owner', { name: agent.name, systemPrompt: agent.systemPrompt, provider: agent.provider });
    expect(db.agent.create).toHaveBeenCalledWith(expect.objectContaining({ data: { ownerId: 'owner', name: agent.name, systemPrompt: agent.systemPrompt, provider: agent.provider } }));
  });

  it('runs the configured prompt and provider', async () => {
    db.agent.findFirst.mockResolvedValue(agent);
    llm.complete.mockResolvedValue({ content: 'Hello', provider: 'openai' });
    await expect(service.run('owner', 'agent', 'Hi')).resolves.toEqual({ content: 'Hello', provider: 'openai' });
    expect(db.agent.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'agent', ownerId: 'owner' } }));
    expect(llm.complete).toHaveBeenCalledWith([{ role: 'SYSTEM', content: 'Be helpful' }, { role: 'USER', content: 'Hi' }], 'openai');
    expect(db.agentRun.create).toHaveBeenCalledWith({ data: { agentId: 'agent', input: 'Hi', provider: 'openai', steps: { create: { sequence: 1, kind: 'MODEL_CALL' } } } });
    expect(db.agentRun.update).toHaveBeenCalledWith({ where: { id: 'run' }, data: { status: 'COMPLETED', output: 'Hello', completedAt: expect.any(Date), steps: { update: { where: { runId_sequence: { runId: 'run', sequence: 1 } }, data: { status: 'COMPLETED', completedAt: expect.any(Date) } } } } });
  });

  it('does not run an agent the caller cannot access', async () => {
    db.agent.findFirst.mockResolvedValue(null);
    await expect(service.run('other', 'agent', 'Hi')).rejects.toBeInstanceOf(NotFoundException);
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('records a failed run without exposing the provider error', async () => {
    db.agent.findFirst.mockResolvedValue(agent);
    llm.complete.mockRejectedValue(new Error('secret provider details'));
    await expect(service.run('owner', 'agent', 'Hi')).rejects.toThrow('secret provider details');
    expect(db.agentRun.update).toHaveBeenCalledWith({ where: { id: 'run' }, data: { status: 'FAILED', error: 'Language model request failed', completedAt: expect.any(Date), steps: { update: { where: { runId_sequence: { runId: 'run', sequence: 1 } }, data: { status: 'FAILED', error: 'Language model request failed', completedAt: expect.any(Date) } } } } });
  });

  it('scopes run history to the owner', async () => {
    db.agent.findFirst.mockResolvedValue(agent);
    db.agentRun.findMany.mockResolvedValue([]);
    await service.listRuns('owner', 'agent');
    expect(db.agentRun.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { agentId: 'agent', agent: { ownerId: 'owner' } }, take: 50 }));
    db.agent.findFirst.mockResolvedValue(null);
    await expect(service.listRuns('other', 'agent')).rejects.toBeInstanceOf(NotFoundException);
    expect(db.agentRun.findMany).toHaveBeenCalledTimes(1);
  });
});

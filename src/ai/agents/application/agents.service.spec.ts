import { NotFoundException } from '@nestjs/common';
import { AgentsService } from './agents.service.js';
import type { PrismaService } from '../../../infrastructure/database/prisma.service.js';

describe('AgentsService', () => {
  const agent = { id: 'agent', name: 'Assistant', systemPrompt: 'Be helpful', provider: 'openai' as const, model: 'gpt-5.4-mini', allowedTools: [] as string[], createdAt: new Date(), updatedAt: new Date() };
  const db = { agent: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() }, agentRun: { create: vi.fn(), update: vi.fn(), findMany: vi.fn() } };
  const service = new AgentsService(db as unknown as PrismaService);

  beforeEach(() => { vi.resetAllMocks(); db.agentRun.create.mockResolvedValue({ id: 'run' }); });

  it('creates agents under the caller', async () => {
    db.agent.create.mockResolvedValue(agent);
    await service.create('owner', { name: agent.name, systemPrompt: agent.systemPrompt, provider: agent.provider, allowedTools: [] });
    expect(db.agent.create).toHaveBeenCalledWith(expect.objectContaining({ data: { ownerId: 'owner', name: agent.name, systemPrompt: agent.systemPrompt, provider: agent.provider, model: 'gpt-5.4-mini', allowedTools: [] } }));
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

  it('rejects a model not priced for the chosen provider', () => {
    expect(() => service.create('owner', { name: 'x', systemPrompt: 'x', provider: 'groq', model: 'gpt-5.4-mini', allowedTools: [] })).toThrow('Model is not available');
    expect(db.agent.create).not.toHaveBeenCalled();
  });
});

import { NotFoundException } from '@nestjs/common';
import { AgentsService } from './agents.service.js';
import type { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import type { LlmService } from '../../llm/application/llm.service.js';

describe('AgentsService', () => {
  const agent = { id: 'agent', name: 'Assistant', systemPrompt: 'Be helpful', provider: 'openai' as const, createdAt: new Date(), updatedAt: new Date() };
  const db = { agent: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() } };
  const llm = { complete: vi.fn() };
  const service = new AgentsService(db as unknown as PrismaService, llm as unknown as LlmService);

  beforeEach(() => vi.resetAllMocks());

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
  });

  it('does not run an agent the caller cannot access', async () => {
    db.agent.findFirst.mockResolvedValue(null);
    await expect(service.run('other', 'agent', 'Hi')).rejects.toBeInstanceOf(NotFoundException);
    expect(llm.complete).not.toHaveBeenCalled();
  });
});

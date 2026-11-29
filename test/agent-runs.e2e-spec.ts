import { CanActivate, ExecutionContext, Injectable, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AgentsController } from '../src/ai/agents/presentation/agents.controller.js';
import { AgentsService } from '../src/ai/agents/application/agents.service.js';
import { AgentExecutionService } from '../src/ai/agents/application/agent-execution.service.js';

@Injectable()
class TestGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    if (req.headers.authorization !== 'Bearer test') return false;
    req[Symbol.for('nestjs.authentication.state')] = { user: { id: 'owner', email: 'test@example.com' } };
    return true;
  }
}

describe('agent run routes', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const runId = '22222222-2222-4222-8222-222222222222';
  const execution = { start: vi.fn(), get: vi.fn(), cancel: vi.fn() };
  it('creates, reads and cancels a run as the authenticated user', async () => {
    execution.start.mockResolvedValue({ id: runId, status: 'RUNNING' });
    execution.get.mockResolvedValue({ id: runId, status: 'RUNNING', steps: [] });
    execution.cancel.mockResolvedValue({ id: runId, status: 'CANCELLED' });
    const module = await Test.createTestingModule({ controllers: [AgentsController], providers: [
      { provide: AgentsService, useValue: {} }, { provide: AgentExecutionService, useValue: execution },
      { provide: APP_GUARD, useClass: TestGuard }, { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
    ] }).compile();
    const app = module.createNestApplication();
    await app.init();
    try {
      const server = app.getHttpServer();
      await request(server).post(`/agents/${id}/runs`).send({ content: 'hi' }).expect(403);
      await request(server).post(`/agents/${id}/runs`).set('Authorization', 'Bearer test').send({ content: '' }).expect(400);
      await request(server).post(`/agents/${id}/runs`).set('Authorization', 'Bearer test').send({ content: 'hi' }).expect(201);
      await request(server).get(`/agents/${id}/runs/${runId}`).set('Authorization', 'Bearer test').expect(200);
      await request(server).post(`/agents/${id}/runs/${runId}/cancel`).set('Authorization', 'Bearer test').expect(200);
      expect(execution.start).toHaveBeenCalledWith('owner', id, 'hi');
      expect(execution.get).toHaveBeenCalledWith('owner', id, runId);
      expect(execution.cancel).toHaveBeenCalledWith('owner', id, runId);
    } finally { await app.close(); }
  });
});

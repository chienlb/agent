import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../../../modules/auth/auth-user.js';
import { llmProviders } from '../../llm/application/providers.js';
import { AgentsService } from '../application/agents.service.js';
import { agentModels } from '../../llm/application/agent-models.js';
import { AgentExecutionService } from '../application/agent-execution.service.js';

const idSchema = z.uuid();
const createSchema = z.object({ name: z.string().trim().min(1).max(200), systemPrompt: z.string().trim().min(1).max(10000), provider: z.enum(llmProviders), model: z.string().trim().min(1).max(200).optional(), allowedTools: z.array(z.enum(['current_time'])).max(1).default([]) });
const runSchema = z.object({ content: z.string().trim().min(1).max(100000) });

@Controller('agents')
export class AgentsController {
  constructor(private readonly agents: AgentsService, private readonly executions: AgentExecutionService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.agents.create(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) { return this.agents.list(user.id); }

  @Get('models')
  @Public()
  models() { return agentModels; }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string) { return this.agents.findOne(user.id, id); }

  @Post(':id/run')
  @HttpCode(200)
  run(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string, @Body({ schema: runSchema }) body: z.infer<typeof runSchema>) {
    return this.executions.runAndWait(user.id, id, body.content);
  }

  @Get(':id/runs')
  listRuns(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string) {
    return this.agents.listRuns(user.id, id);
  }

  @Post(':id/runs')
  start(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string, @Body({ schema: runSchema }) body: z.infer<typeof runSchema>) { return this.executions.start(user.id, id, body.content); }

  @Get(':id/runs/:runId')
  getRun(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string, @Param('runId', { schema: idSchema }) runId: string) { return this.executions.get(user.id, id, runId); }

  @Post(':id/runs/:runId/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string, @Param('runId', { schema: idSchema }) runId: string) { return this.executions.cancel(user.id, id, runId); }
}

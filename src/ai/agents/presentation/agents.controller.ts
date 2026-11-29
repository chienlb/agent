import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../../../modules/auth/auth-user.js';
import { llmProviders } from '../../llm/application/providers.js';
import { AgentsService } from '../application/agents.service.js';

const idSchema = z.uuid();
const createSchema = z.object({ name: z.string().trim().min(1).max(200), systemPrompt: z.string().trim().min(1).max(10000), provider: z.enum(llmProviders) });
const runSchema = z.object({ content: z.string().trim().min(1).max(100000) });

@Controller('agents')
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: createSchema }) body: z.infer<typeof createSchema>) {
    return this.agents.create(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) { return this.agents.list(user.id); }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string) { return this.agents.findOne(user.id, id); }

  @Post(':id/run')
  @HttpCode(200)
  run(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string, @Body({ schema: runSchema }) body: z.infer<typeof runSchema>) {
    return this.agents.run(user.id, id, body.content);
  }

  @Get(':id/runs')
  listRuns(@CurrentUser() user: AuthUser, @Param('id', { schema: idSchema }) id: string) {
    return this.agents.listRuns(user.id, id);
  }
}

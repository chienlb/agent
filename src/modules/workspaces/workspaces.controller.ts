import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '../auth/auth-user.js';
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
  workspaceIdSchema,
  type CreateWorkspaceBody,
  type UpdateWorkspaceBody,
} from './workspaces.schemas.js';
import { WorkspacesService } from './workspaces.service.js';

@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createWorkspaceSchema }) body: CreateWorkspaceBody,
  ) {
    return this.workspaces.create(user.id, body.name);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.workspaces.list(user.id);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: workspaceIdSchema }) id: string,
  ) {
    return this.workspaces.findOne(user.id, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: workspaceIdSchema }) id: string,
    @Body({ schema: updateWorkspaceSchema }) body: UpdateWorkspaceBody,
  ) {
    return this.workspaces.update(user.id, id, body.name);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: workspaceIdSchema }) id: string,
  ) {
    await this.workspaces.remove(user.id, id);
  }
}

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
import { normalizeApiError } from '../../common/http/normalize-api-error.js';
import { WorkspacesService } from './workspaces.service.js';

@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post()
  @HttpCode(201)
  async create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createWorkspaceSchema }) body: CreateWorkspaceBody,
  ) {
    try {
      return await this.workspaces.create(user.id, body.name);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Get()
  @HttpCode(200)
  async list(@CurrentUser() user: AuthUser) {
    try {
      return await this.workspaces.list(user.id);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Get(':id')
  @HttpCode(200)
  async findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: workspaceIdSchema }) id: string,
  ) {
    try {
      return await this.workspaces.findOne(user.id, id);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Patch(':id')
  @HttpCode(200)
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: workspaceIdSchema }) id: string,
    @Body({ schema: updateWorkspaceSchema }) body: UpdateWorkspaceBody,
  ) {
    try {
      return await this.workspaces.update(user.id, id, body.name);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: workspaceIdSchema }) id: string,
  ) {
    try {
      await this.workspaces.remove(user.id, id);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }
}

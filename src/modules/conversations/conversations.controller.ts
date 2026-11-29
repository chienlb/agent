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
  conversationIdSchema,
  createConversationSchema,
  updateConversationSchema,
  workspaceIdSchema,
  type CreateConversationBody,
  type UpdateConversationBody,
} from './conversations.schemas.js';
import { normalizeApiError } from '../../common/http/normalize-api-error.js';
import { ConversationsService } from './conversations.service.js';

@Controller('workspaces/:workspaceId/conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Post()
  @HttpCode(201)
  async create(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Body({ schema: createConversationSchema }) body: CreateConversationBody,
  ) {
    try {
      return await this.conversations.create(user.id, workspaceId, body.name);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Get()
  @HttpCode(200)
  async list(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
  ) {
    try {
      return await this.conversations.list(user.id, workspaceId);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Get(':id')
  @HttpCode(200)
  async findOne(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ) {
    try {
      return await this.conversations.findOne(user.id, workspaceId, id);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Patch(':id')
  @HttpCode(200)
  async update(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('id', { schema: conversationIdSchema }) id: string,
    @Body({ schema: updateConversationSchema }) body: UpdateConversationBody,
  ) {
    try {
      return await this.conversations.update(user.id, workspaceId, id, body.name);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ) {
    try {
      await this.conversations.remove(user.id, workspaceId, id);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }
}

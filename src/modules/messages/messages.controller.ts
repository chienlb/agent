import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Readable } from 'node:stream';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '../auth/auth-user.js';
import { normalizeApiError } from '../../common/http/normalize-api-error.js';
import {
  conversationIdSchema,
  createMessageSchema,
  messageIdSchema,
  replySchema,
  updateMessageSchema,
  workspaceIdSchema,
  type CreateMessageBody,
  type ReplyBody,
  type UpdateMessageBody,
} from './messages.schemas.js';
import { MessagesService } from './messages.service.js';

@Controller('workspaces/:workspaceId/conversations/:conversationId/messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Post()
  @HttpCode(201)
  async create(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('conversationId', { schema: conversationIdSchema })
    conversationId: string,
    @Body({ schema: createMessageSchema }) body: CreateMessageBody,
  ) {
    try {
      return await this.messages.create(
        user.id,
        workspaceId,
        conversationId,
        body.content,
        body.role,
      );
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Post('reply')
  @HttpCode(201)
  async reply(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('conversationId', { schema: conversationIdSchema })
    conversationId: string,
    @Body({ schema: replySchema }) body: ReplyBody,
  ) {
    try {
      return await this.messages.reply(
        user.id,
        workspaceId,
        conversationId,
        body.content,
        body.provider,
      );
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Post('reply/stream')
  @HttpCode(200)
  async replyStream(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('conversationId', { schema: conversationIdSchema })
    conversationId: string,
    @Body({ schema: replySchema }) body: ReplyBody,
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      const events = await this.messages.replyStream(
        user.id,
        workspaceId,
        conversationId,
        body.content,
        body.provider,
      );
      response.set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      return Readable.from(events, { objectMode: false });
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Get()
  @HttpCode(200)
  async list(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('conversationId', { schema: conversationIdSchema })
    conversationId: string,
  ) {
    try {
      return await this.messages.list(user.id, workspaceId, conversationId);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Get(':id')
  @HttpCode(200)
  async findOne(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('conversationId', { schema: conversationIdSchema })
    conversationId: string,
    @Param('id', { schema: messageIdSchema }) id: string,
  ) {
    try {
      return await this.messages.findOne(
        user.id,
        workspaceId,
        conversationId,
        id,
      );
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Patch(':id')
  @HttpCode(200)
  async update(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('conversationId', { schema: conversationIdSchema })
    conversationId: string,
    @Param('id', { schema: messageIdSchema }) id: string,
    @Body({ schema: updateMessageSchema }) body: UpdateMessageBody,
  ) {
    try {
      return await this.messages.update(
        user.id,
        workspaceId,
        conversationId,
        id,
        body.content,
      );
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('conversationId', { schema: conversationIdSchema })
    conversationId: string,
    @Param('id', { schema: messageIdSchema }) id: string,
  ) {
    try {
      await this.messages.remove(user.id, workspaceId, conversationId, id);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }
}

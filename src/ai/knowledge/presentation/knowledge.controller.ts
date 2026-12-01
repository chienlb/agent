import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '../../../modules/auth/auth-user.js';
import { normalizeApiError } from '../../../common/http/normalize-api-error.js';
import {
  createKnowledgeDocumentSchema,
  documentIdSchema,
  searchKnowledgeSchema,
  workspaceIdSchema,
  type CreateKnowledgeDocumentBody,
  type SearchKnowledgeBody,
} from '../knowledge.schemas.js';
import { KnowledgeService } from '../application/knowledge.service.js';
import { YouSearchService } from '../application/you-search.service.js';

@Controller('workspaces/:workspaceId/knowledge')
export class KnowledgeController {
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly youSearch: YouSearchService,
  ) {}

  @Post('you-search')
  @HttpCode(200)
  async youSearchRoute(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Body({ schema: searchKnowledgeSchema }) body: SearchKnowledgeBody,
  ) {
    await this.knowledge.listDocuments(user.id, workspaceId);
    return this.youSearch.search(body.query, body.limit);
  }

  @Post('documents')
  @HttpCode(201)
  async createDocument(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Body({ schema: createKnowledgeDocumentSchema })
    body: CreateKnowledgeDocumentBody,
  ) {
    try {
      return await this.knowledge.createDocument(
        user.id,
        workspaceId,
        body.title,
        body.content,
      );
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Get('documents')
  @HttpCode(200)
  async listDocuments(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
  ) {
    try {
      return await this.knowledge.listDocuments(user.id, workspaceId);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Delete('documents/:documentId')
  @HttpCode(204)
  async deleteDocument(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Param('documentId', { schema: documentIdSchema }) documentId: string,
  ) {
    try {
      await this.knowledge.deleteDocument(user.id, workspaceId, documentId);
    } catch (error) {
      throw normalizeApiError(error);
    }
  }

  @Post('search')
  @HttpCode(200)
  async search(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', { schema: workspaceIdSchema }) workspaceId: string,
    @Body({ schema: searchKnowledgeSchema }) body: SearchKnowledgeBody,
  ) {
    try {
      return await this.knowledge.search(
        user.id,
        workspaceId,
        body.query,
        body.limit,
      );
    } catch (error) {
      throw normalizeApiError(error);
    }
  }
}

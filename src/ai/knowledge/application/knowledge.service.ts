import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import { EmbeddingService } from './embedding.service.js';
import { splitTextIntoChunks } from './text-chunker.js';

const DOCUMENT_SELECT = {
  id: true,
  title: true,
  createdAt: true,
} as const;

const DEFAULT_SEARCH_LIMIT = 5;

export type KnowledgeMatch = {
  chunkId: string;
  documentId: string;
  title: string;
  ordinal: number;
  content: string;
  similarity: number;
};

type KnowledgeSearchRow = KnowledgeMatch;

@Injectable()
export class KnowledgeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
  ) {}

  async createDocument(
    userId: string,
    workspaceId: string,
    title: string,
    content: string,
  ) {
    await this.requireWorkspace(userId, workspaceId);
    const normalizedContent = content
      .normalize('NFKC')
      .replace(/\s+/gu, ' ')
      .trim();
    const contentHash = createHash('sha256')
      .update(normalizedContent)
      .digest('hex');
    const existing = await this.prisma.knowledgeDocument.findFirst({
      where: { workspaceId, contentHash },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'A document with identical content already exists in this workspace',
      );
    }

    const chunks = splitTextIntoChunks(normalizedContent);
    if (chunks.length === 0) {
      throw new BadRequestException('Document content must not be empty');
    }
    const vectors = await this.embeddings.embed(chunks);
    if (vectors.length !== chunks.length) {
      throw new Error('Embedding count does not match document chunk count');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const document = await tx.knowledgeDocument.create({
          data: { workspaceId, title, contentHash },
          select: DOCUMENT_SELECT,
        });
        const rows = chunks.map(
          (chunk, ordinal) => Prisma.sql`(
            ${workspaceId}::uuid,
            ${document.id}::uuid,
            ${ordinal},
            ${chunk},
            ${toVectorLiteral(vectors[ordinal]!)}::extensions.vector(1536)
          )`,
        );
        await tx.$executeRaw(Prisma.sql`
          INSERT INTO "KnowledgeChunk"
            ("workspaceId", "documentId", "ordinal", "content", "embedding")
          VALUES ${Prisma.join(rows)}
        `);
        return { ...document, chunkCount: chunks.length };
      });
    } catch (error) {
      if (hasPrismaCode(error, 'P2002')) {
        throw new ConflictException(
          'A document with identical content already exists in this workspace',
        );
      }
      if (hasPrismaCode(error, 'P2003')) {
        throw new NotFoundException('Workspace not found');
      }
      throw error;
    }
  }

  async listDocuments(userId: string, workspaceId: string) {
    await this.requireWorkspace(userId, workspaceId);
    return this.prisma.knowledgeDocument.findMany({
      where: { workspaceId },
      select: {
        ...DOCUMENT_SELECT,
        _count: { select: { chunks: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deleteDocument(
    userId: string,
    workspaceId: string,
    documentId: string,
  ): Promise<void> {
    await this.requireWorkspace(userId, workspaceId);
    const deleted = await this.prisma.knowledgeDocument.deleteMany({
      where: { id: documentId, workspaceId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Knowledge document not found');
    }
  }

  async search(
    userId: string,
    workspaceId: string,
    query: string,
    limit = DEFAULT_SEARCH_LIMIT,
  ): Promise<KnowledgeMatch[]> {
    await this.requireWorkspace(userId, workspaceId);
    if (query.trim().length === 0) {
      throw new BadRequestException('Search query must not be empty');
    }
    const chunkCount = await this.prisma.knowledgeChunk.count({
      where: { workspaceId },
    });
    if (chunkCount === 0) return [];

    const [vector] = await this.embeddings.embed([query]);
    if (!vector) {
      throw new Error('Embedding provider returned no query vector');
    }

    const vectorLiteral = toVectorLiteral(vector);
    return this.prisma.$queryRaw<KnowledgeSearchRow[]>`
      SELECT
        chunk."id" AS "chunkId",
        document."id" AS "documentId",
        document."title" AS "title",
        chunk."ordinal" AS "ordinal",
        chunk."content" AS "content",
        1 - (
          chunk."embedding" OPERATOR(extensions.<=>)
          ${vectorLiteral}::extensions.vector(1536)
        ) AS "similarity"
      FROM "KnowledgeChunk" AS chunk
      INNER JOIN "KnowledgeDocument" AS document
        ON document."id" = chunk."documentId"
      WHERE chunk."workspaceId" = ${workspaceId}::uuid
      ORDER BY
        chunk."embedding" OPERATOR(extensions.<=>)
        ${vectorLiteral}::extensions.vector(1536)
      LIMIT ${limit}
    `;
  }

  private async requireWorkspace(
    userId: string,
    workspaceId: string,
  ): Promise<void> {
    const workspace = await this.prisma.workspace.findFirst({
      where: { id: workspaceId, ownerId: userId },
      select: { id: true },
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }
  }
}

function toVectorLiteral(vector: readonly number[]): string {
  if (
    vector.length !== 1536 ||
    vector.some((value) => !Number.isFinite(value))
  ) {
    throw new Error('Invalid embedding vector');
  }
  return `[${vector.join(',')}]`;
}

function hasPrismaCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  );
}

import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service.js';
import { EmbeddingService } from './embedding.service.js';
import { KnowledgeService } from './knowledge.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const workspaceId = '22222222-2222-4222-8222-222222222222';
const documentId = '33333333-3333-4333-8333-333333333333';
const createdAt = new Date('2026-11-30T00:00:00.000Z');
const vector = Array.from({ length: 1536 }, () => 0.1);
const document = { id: documentId, title: 'Guide', createdAt };

describe('KnowledgeService', () => {
  const transaction = {
    knowledgeDocument: { create: vi.fn() },
    $executeRaw: vi.fn(),
  };
  const prisma = {
    $transaction: vi.fn((callback: (tx: unknown) => unknown) =>
      callback(transaction),
    ),
    $queryRaw: vi.fn(),
    workspace: { findFirst: vi.fn() },
    knowledgeDocument: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    knowledgeChunk: { count: vi.fn() },
  };
  const embeddings = { embed: vi.fn() };
  const service = new KnowledgeService(
    prisma as unknown as PrismaService,
    embeddings as unknown as EmbeddingService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.workspace.findFirst.mockResolvedValue({ id: workspaceId });
    prisma.knowledgeDocument.findFirst.mockResolvedValue(null);
    prisma.knowledgeDocument.findMany.mockResolvedValue([]);
    prisma.knowledgeDocument.deleteMany.mockResolvedValue({ count: 1 });
    prisma.knowledgeChunk.count.mockResolvedValue(1);
    transaction.knowledgeDocument.create.mockResolvedValue(document);
    transaction.$executeRaw.mockResolvedValue(1);
    embeddings.embed.mockResolvedValue([vector]);
  });

  it('chunks, embeds, and persists a document for its workspace', async () => {
    await expect(
      service.createDocument(
        userId,
        workspaceId,
        'Guide',
        'How vectors are stored.',
      ),
    ).resolves.toEqual({ ...document, chunkCount: 1 });

    expect(prisma.workspace.findFirst).toHaveBeenCalledWith({
      where: { id: workspaceId, ownerId: userId },
      select: { id: true },
    });
    expect(embeddings.embed).toHaveBeenCalledWith(['How vectors are stored.']);
    expect(transaction.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('does not embed a document for a workspace the user does not own', async () => {
    prisma.workspace.findFirst.mockResolvedValue(null);

    await expect(
      service.createDocument(userId, workspaceId, 'Guide', 'Some text'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(embeddings.embed).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects duplicate content before paying for another embedding', async () => {
    prisma.knowledgeDocument.findFirst.mockResolvedValue({ id: documentId });

    await expect(
      service.createDocument(userId, workspaceId, 'Guide', 'Some text'),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(embeddings.embed).not.toHaveBeenCalled();
  });

  it('does not call embeddings when a workspace has no chunks', async () => {
    prisma.knowledgeChunk.count.mockResolvedValue(0);

    await expect(
      service.search(userId, workspaceId, 'What is vector search?'),
    ).resolves.toEqual([]);

    expect(embeddings.embed).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('searches only the requested workspace and returns ranked matches', async () => {
    const match = {
      chunkId: 'chunk-id',
      documentId,
      title: 'Guide',
      ordinal: 0,
      content: 'Vectors are stored in pgvector.',
      similarity: 0.9,
    };
    prisma.$queryRaw.mockResolvedValue([match]);

    await expect(
      service.search(userId, workspaceId, 'Where are vectors?', 3),
    ).resolves.toEqual([match]);

    expect(embeddings.embed).toHaveBeenCalledWith(['Where are vectors?']);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

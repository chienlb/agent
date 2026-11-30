import { z } from 'zod';

export const workspaceIdSchema = z.uuid();
export const documentIdSchema = z.uuid();

export const createKnowledgeDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(50_000),
});

export type CreateKnowledgeDocumentBody = z.infer<
  typeof createKnowledgeDocumentSchema
>;

export const searchKnowledgeSchema = z.object({
  query: z.string().trim().min(1).max(4_000),
  limit: z.coerce.number().int().min(1).max(10).optional(),
});

export type SearchKnowledgeBody = z.infer<typeof searchKnowledgeSchema>;

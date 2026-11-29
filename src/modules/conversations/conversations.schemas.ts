import { z } from 'zod';

export const workspaceIdSchema = z.uuid();
export const conversationIdSchema = z.uuid();

export const createConversationSchema = z.object({
  name: z.string().trim().min(1).max(200),
});

export type CreateConversationBody = z.infer<typeof createConversationSchema>;

export const updateConversationSchema = z.object({
  name: z.string().trim().min(1).max(200),
});

export type UpdateConversationBody = z.infer<typeof updateConversationSchema>;

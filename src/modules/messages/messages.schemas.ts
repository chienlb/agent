import { z } from 'zod';
import { llmProviders } from '../../ai/llm/application/providers.js';

export const workspaceIdSchema = z.uuid();
export const conversationIdSchema = z.uuid();
export const messageIdSchema = z.uuid();

export const messageRoleSchema = z.enum(['USER', 'ASSISTANT', 'SYSTEM']);

export const createMessageSchema = z.object({
  content: z.string().trim().min(1).max(100_000),
  role: messageRoleSchema,
});

export type CreateMessageBody = z.infer<typeof createMessageSchema>;
export type MessageRoleName = CreateMessageBody['role'];

export const updateMessageSchema = z.object({
  content: z.string().trim().min(1).max(100_000),
});

export type UpdateMessageBody = z.infer<typeof updateMessageSchema>;

export const replySchema = z.object({
  content: z.string().trim().min(1).max(100_000),
  provider: z.enum(llmProviders).optional(),
});

export type ReplyBody = z.infer<typeof replySchema>;

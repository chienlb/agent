import { z } from 'zod';

export const workspaceIdSchema = z.uuid();

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(200),
});

export type CreateWorkspaceBody = z.infer<typeof createWorkspaceSchema>;

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(200),
});

export type UpdateWorkspaceBody = z.infer<typeof updateWorkspaceSchema>;

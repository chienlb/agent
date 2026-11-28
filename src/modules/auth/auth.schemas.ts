import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email());

export const registerSchema = z.object({
  email,
  password: z.string().min(8).max(128),
});

export type RegisterBody = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(4096),
});

export type LoginBody = z.infer<typeof loginSchema>;

export const logoutSchema = z.object({
  refreshToken: z.string().min(1),
});

export type LogoutBody = z.infer<typeof logoutSchema>;

export const refreshSchema = logoutSchema;

export type RefreshBody = LogoutBody;

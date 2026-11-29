-- CreateEnum
CREATE TYPE "LlmProvider" AS ENUM ('openai', 'anthropic', 'gemini', 'groq');

-- AlterTable
ALTER TABLE "Message" ADD COLUMN "provider" "LlmProvider";

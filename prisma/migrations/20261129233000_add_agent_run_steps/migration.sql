CREATE TABLE "AgentRunStep" (
  "id" UUID NOT NULL,
  "runId" UUID NOT NULL,
  "sequence" INTEGER NOT NULL,
  "kind" TEXT NOT NULL,
  "status" "AgentRunStatus" NOT NULL DEFAULT 'RUNNING',
  "error" TEXT,
  "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(3),
  CONSTRAINT "AgentRunStep_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AgentRunStep_runId_sequence_key" ON "AgentRunStep"("runId", "sequence");
ALTER TABLE "AgentRunStep" ADD CONSTRAINT "AgentRunStep_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

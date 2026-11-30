ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN "githubId" TEXT;
CREATE UNIQUE INDEX "User_githubId_key" ON "User"("githubId");

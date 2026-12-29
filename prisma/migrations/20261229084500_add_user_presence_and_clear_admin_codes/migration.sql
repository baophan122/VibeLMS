-- AlterTable
ALTER TABLE "User" ADD COLUMN "lastSeenAt" DATETIME;

-- CreateIndex
CREATE INDEX "User_role_lastSeenAt_idx" ON "User"("role", "lastSeenAt");

-- Admins should not have teacher codes
UPDATE "User"
SET "teacherCode" = NULL
WHERE "role" = 'ADMIN' AND "teacherCode" IS NOT NULL;

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorId" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_IeltsAssignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classroomId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "openAt" DATETIME,
    "dueAt" DATETIME,
    "allowExam" BOOLEAN NOT NULL DEFAULT true,
    "allowPractice" BOOLEAN NOT NULL DEFAULT true,
    "showAnswerKey" BOOLEAN NOT NULL DEFAULT true,
    "lockSections" BOOLEAN NOT NULL DEFAULT false,
    "maxAttempts" INTEGER NOT NULL DEFAULT 2,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IeltsAssignment_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IeltsAssignment_testId_fkey" FOREIGN KEY ("testId") REFERENCES "IeltsTest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_IeltsAssignment" ("allowExam", "allowPractice", "classroomId", "createdAt", "dueAt", "id", "maxAttempts", "openAt", "showAnswerKey", "testId", "title", "updatedAt") SELECT "allowExam", "allowPractice", "classroomId", "createdAt", "dueAt", "id", "maxAttempts", "openAt", "showAnswerKey", "testId", "title", "updatedAt" FROM "IeltsAssignment";
DROP TABLE "IeltsAssignment";
ALTER TABLE "new_IeltsAssignment" RENAME TO "IeltsAssignment";
CREATE INDEX "IeltsAssignment_classroomId_dueAt_idx" ON "IeltsAssignment"("classroomId", "dueAt");
CREATE INDEX "IeltsAssignment_testId_idx" ON "IeltsAssignment"("testId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

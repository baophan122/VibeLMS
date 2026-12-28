-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Classroom" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teacherId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "levelLabel" TEXT NOT NULL DEFAULT 'Target Band 6.5-7.5',
    "accentColor" TEXT NOT NULL DEFAULT '#1D4E89',
    "joinCode" TEXT NOT NULL,
    "joinEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isIeltsClass" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Classroom_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Classroom" ("accentColor", "createdAt", "description", "id", "isArchived", "joinCode", "joinEnabled", "levelLabel", "teacherId", "title", "updatedAt") SELECT "accentColor", "createdAt", "description", "id", "isArchived", "joinCode", "joinEnabled", "levelLabel", "teacherId", "title", "updatedAt" FROM "Classroom";
DROP TABLE "Classroom";
ALTER TABLE "new_Classroom" RENAME TO "Classroom";
CREATE UNIQUE INDEX "Classroom_joinCode_key" ON "Classroom"("joinCode");
CREATE INDEX "Classroom_teacherId_isArchived_idx" ON "Classroom"("teacherId", "isArchived");
CREATE TABLE "new_Exercise" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "skill" TEXT NOT NULL DEFAULT 'GRAMMAR',
    "kind" TEXT NOT NULL DEFAULT 'ASSIGNMENT',
    "level" TEXT NOT NULL DEFAULT 'B2 / Band 6.5',
    "instructions" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "isWorksheet" BOOLEAN NOT NULL DEFAULT false,
    "worksheetFileId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Exercise_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Exercise_worksheetFileId_fkey" FOREIGN KEY ("worksheetFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Exercise" ("authorId", "createdAt", "description", "id", "instructions", "isWorksheet", "level", "skill", "status", "title", "updatedAt", "worksheetFileId") SELECT "authorId", "createdAt", "description", "id", "instructions", "isWorksheet", "level", "skill", "status", "title", "updatedAt", "worksheetFileId" FROM "Exercise";
DROP TABLE "Exercise";
ALTER TABLE "new_Exercise" RENAME TO "Exercise";
CREATE INDEX "Exercise_authorId_status_idx" ON "Exercise"("authorId", "status");
CREATE INDEX "Exercise_skill_idx" ON "Exercise"("skill");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- Preserve IELTS Practice access for existing IELTS cohorts
UPDATE "Classroom" SET "isIeltsClass" = 1 WHERE LOWER("title") LIKE '%ielts%';

-- CreateTable
CREATE TABLE "SessionResource" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "materialId" TEXT,
    "vocabDeckId" TEXT,
    "exerciseId" TEXT,
    "ieltsTestId" TEXT,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SessionResource_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassroomSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SessionResource_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "LearningMaterial" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SessionResource_vocabDeckId_fkey" FOREIGN KEY ("vocabDeckId") REFERENCES "VocabDeck" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SessionResource_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SessionResource_ieltsTestId_fkey" FOREIGN KEY ("ieltsTestId") REFERENCES "IeltsTest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DictationAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "fileAssetId" TEXT NOT NULL,
    "materialId" TEXT,
    "ieltsTestId" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "completedSegments" INTEGER NOT NULL DEFAULT 0,
    "totalSegments" INTEGER NOT NULL DEFAULT 0,
    "perfectSegments" INTEGER NOT NULL DEFAULT 0,
    "avgAccuracy" REAL NOT NULL DEFAULT 0,
    "bestAccuracy" REAL NOT NULL DEFAULT 0,
    "attemptsCount" INTEGER NOT NULL DEFAULT 1,
    "completedAt" DATETIME,
    "updatedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DictationAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DictationAttempt_fileAssetId_fkey" FOREIGN KEY ("fileAssetId") REFERENCES "FileAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DictationAttempt_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "LearningMaterial" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DictationAttempt_ieltsTestId_fkey" FOREIGN KEY ("ieltsTestId") REFERENCES "IeltsTest" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ClassroomSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classroomId" TEXT,
    "studentId" TEXT,
    "creatorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "lessonSummary" TEXT NOT NULL DEFAULT '',
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME NOT NULL,
    "meetingUrl" TEXT,
    "location" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ClassroomSession_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClassroomSession_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClassroomSession_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_ClassroomSession" ("classroomId", "createdAt", "creatorId", "description", "endsAt", "id", "location", "meetingUrl", "startsAt", "studentId", "title", "updatedAt") SELECT "classroomId", "createdAt", "creatorId", "description", "endsAt", "id", "location", "meetingUrl", "startsAt", "studentId", "title", "updatedAt" FROM "ClassroomSession";
DROP TABLE "ClassroomSession";
ALTER TABLE "new_ClassroomSession" RENAME TO "ClassroomSession";
CREATE INDEX "ClassroomSession_classroomId_startsAt_idx" ON "ClassroomSession"("classroomId", "startsAt");
CREATE INDEX "ClassroomSession_studentId_startsAt_idx" ON "ClassroomSession"("studentId", "startsAt");
CREATE INDEX "ClassroomSession_creatorId_startsAt_idx" ON "ClassroomSession"("creatorId", "startsAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "SessionResource_sessionId_orderIndex_idx" ON "SessionResource"("sessionId", "orderIndex");

-- CreateIndex
CREATE INDEX "SessionResource_materialId_idx" ON "SessionResource"("materialId");

-- CreateIndex
CREATE INDEX "SessionResource_vocabDeckId_idx" ON "SessionResource"("vocabDeckId");

-- CreateIndex
CREATE INDEX "SessionResource_exerciseId_idx" ON "SessionResource"("exerciseId");

-- CreateIndex
CREATE INDEX "SessionResource_ieltsTestId_idx" ON "SessionResource"("ieltsTestId");

-- CreateIndex
CREATE INDEX "DictationAttempt_userId_updatedAt_idx" ON "DictationAttempt"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "DictationAttempt_materialId_idx" ON "DictationAttempt"("materialId");

-- CreateIndex
CREATE INDEX "DictationAttempt_ieltsTestId_idx" ON "DictationAttempt"("ieltsTestId");

-- CreateIndex
CREATE INDEX "DictationAttempt_fileAssetId_idx" ON "DictationAttempt"("fileAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "DictationAttempt_userId_fileAssetId_key" ON "DictationAttempt"("userId", "fileAssetId");

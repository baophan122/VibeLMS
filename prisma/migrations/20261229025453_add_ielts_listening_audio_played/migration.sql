-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_IeltsAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "testId" TEXT NOT NULL,
    "assignmentId" TEXT,
    "studentId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'EXAM',
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "currentSkill" TEXT NOT NULL DEFAULT 'LISTENING',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sectionStartedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME,
    "sectionDeadlinesJson" TEXT,
    "submittedAt" DATETIME,
    "gradedAt" DATETIME,
    "gradedById" TEXT,
    "highlightsJson" TEXT,
    "listeningAudioPlayed" BOOLEAN NOT NULL DEFAULT false,
    "listeningRaw" INTEGER,
    "listeningBand" REAL,
    "readingRaw" INTEGER,
    "readingBand" REAL,
    "writingT1Band" REAL,
    "writingT2Band" REAL,
    "writingBand" REAL,
    "speakingBand" REAL,
    "overallBand" REAL,
    "rubricScoresJson" TEXT,
    "overallFeedback" TEXT,
    "correctedFileId" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IeltsAttempt_testId_fkey" FOREIGN KEY ("testId") REFERENCES "IeltsTest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IeltsAttempt_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "IeltsAssignment" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "IeltsAttempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "IeltsAttempt_gradedById_fkey" FOREIGN KEY ("gradedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "IeltsAttempt_correctedFileId_fkey" FOREIGN KEY ("correctedFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_IeltsAttempt" ("assignmentId", "correctedFileId", "currentSkill", "expiresAt", "gradedAt", "gradedById", "highlightsJson", "id", "listeningBand", "listeningRaw", "mode", "overallBand", "overallFeedback", "readingBand", "readingRaw", "rubricScoresJson", "sectionDeadlinesJson", "sectionStartedAt", "speakingBand", "startedAt", "status", "studentId", "submittedAt", "testId", "updatedAt", "writingBand", "writingT1Band", "writingT2Band") SELECT "assignmentId", "correctedFileId", "currentSkill", "expiresAt", "gradedAt", "gradedById", "highlightsJson", "id", "listeningBand", "listeningRaw", "mode", "overallBand", "overallFeedback", "readingBand", "readingRaw", "rubricScoresJson", "sectionDeadlinesJson", "sectionStartedAt", "speakingBand", "startedAt", "status", "studentId", "submittedAt", "testId", "updatedAt", "writingBand", "writingT1Band", "writingT2Band" FROM "IeltsAttempt";
DROP TABLE "IeltsAttempt";
ALTER TABLE "new_IeltsAttempt" RENAME TO "IeltsAttempt";
CREATE INDEX "IeltsAttempt_studentId_status_idx" ON "IeltsAttempt"("studentId", "status");
CREATE INDEX "IeltsAttempt_testId_status_idx" ON "IeltsAttempt"("testId", "status");
CREATE INDEX "IeltsAttempt_status_submittedAt_idx" ON "IeltsAttempt"("status", "submittedAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

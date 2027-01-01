/*
  Warnings:

  - You are about to drop the column `navProgressLabel` on the `SiteSetting` table. All the data in the column will be lost.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AuthToken" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "codeHash" TEXT,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_AuthToken" ("codeHash", "createdAt", "expiresAt", "id", "tokenHash", "type", "usedAt", "userId") SELECT "codeHash", "createdAt", "expiresAt", "id", "tokenHash", "type", "usedAt", "userId" FROM "AuthToken";
DROP TABLE "AuthToken";
ALTER TABLE "new_AuthToken" RENAME TO "AuthToken";
CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");
CREATE INDEX "AuthToken_userId_type_idx" ON "AuthToken"("userId", "type");
CREATE INDEX "AuthToken_expiresAt_idx" ON "AuthToken"("expiresAt");
CREATE TABLE "new_IeltsAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "testId" TEXT NOT NULL,
    "assignmentId" TEXT,
    "studentId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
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
    "listeningPlayedGroupIdsJson" TEXT,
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
INSERT INTO "new_IeltsAttempt" ("assignmentId", "attemptNumber", "correctedFileId", "currentSkill", "expiresAt", "gradedAt", "gradedById", "highlightsJson", "id", "listeningAudioPlayed", "listeningBand", "listeningPlayedGroupIdsJson", "listeningRaw", "mode", "overallBand", "overallFeedback", "readingBand", "readingRaw", "rubricScoresJson", "sectionDeadlinesJson", "sectionStartedAt", "speakingBand", "startedAt", "status", "studentId", "submittedAt", "testId", "updatedAt", "writingBand", "writingT1Band", "writingT2Band") SELECT "assignmentId", CASE WHEN "assignmentId" IS NULL THEN 1 ELSE ROW_NUMBER() OVER (PARTITION BY "assignmentId", "studentId" ORDER BY "startedAt" ASC, "id" ASC) END, "correctedFileId", "currentSkill", "expiresAt", "gradedAt", "gradedById", "highlightsJson", "id", "listeningAudioPlayed", "listeningBand", "listeningPlayedGroupIdsJson", "listeningRaw", "mode", "overallBand", "overallFeedback", "readingBand", "readingRaw", "rubricScoresJson", "sectionDeadlinesJson", "sectionStartedAt", "speakingBand", "startedAt", "status", "studentId", "submittedAt", "testId", "updatedAt", "writingBand", "writingT1Band", "writingT2Band" FROM "IeltsAttempt";
DROP TABLE "IeltsAttempt";
ALTER TABLE "new_IeltsAttempt" RENAME TO "IeltsAttempt";
CREATE INDEX "IeltsAttempt_studentId_status_idx" ON "IeltsAttempt"("studentId", "status");
CREATE INDEX "IeltsAttempt_testId_status_idx" ON "IeltsAttempt"("testId", "status");
CREATE INDEX "IeltsAttempt_status_submittedAt_idx" ON "IeltsAttempt"("status", "submittedAt");
CREATE UNIQUE INDEX "IeltsAttempt_assignmentId_studentId_attemptNumber_key" ON "IeltsAttempt"("assignmentId", "studentId", "attemptNumber");
CREATE TABLE "new_SiteSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "brandName" TEXT NOT NULL DEFAULT 'VibeLMS',
    "brandTagline" TEXT NOT NULL DEFAULT 'English Learning',
    "logoFileId" TEXT,
    "faviconFileId" TEXT,
    "announcementBanner" TEXT NOT NULL DEFAULT '',
    "announcementTone" TEXT NOT NULL DEFAULT 'info',
    "primaryColor" TEXT NOT NULL DEFAULT '#1D4E89',
    "secondaryColor" TEXT NOT NULL DEFAULT '#0E7490',
    "accentColor" TEXT NOT NULL DEFAULT '#7C3AED',
    "borderRadius" TEXT NOT NULL DEFAULT 'rounded',
    "fontScale" TEXT NOT NULL DEFAULT 'default',
    "defaultColorMode" TEXT NOT NULL DEFAULT 'light',
    "navDashboardLabel" TEXT NOT NULL DEFAULT 'Dashboard',
    "navScheduleLabel" TEXT NOT NULL DEFAULT 'Schedule',
    "navClassroomsLabel" TEXT NOT NULL DEFAULT 'Classrooms',
    "navExercisesLabel" TEXT NOT NULL DEFAULT 'Exercises',
    "navGradingLabel" TEXT NOT NULL DEFAULT 'Grading Queue',
    "navIeltsLabel" TEXT NOT NULL DEFAULT 'IELTS Practice',
    "navVocabLabel" TEXT NOT NULL DEFAULT 'Vocabulary',
    "navMaterialsLabel" TEXT NOT NULL DEFAULT 'Materials',
    "navAdminLabel" TEXT NOT NULL DEFAULT 'Admin Console',
    "allowSelfRegistration" BOOLEAN NOT NULL DEFAULT true,
    "defaultJoinEnabled" BOOLEAN NOT NULL DEFAULT true,
    "defaultNewCardsPerDay" INTEGER NOT NULL DEFAULT 15,
    "defaultVoiceAccent" TEXT NOT NULL DEFAULT 'gb',
    "enableVocabSection" BOOLEAN NOT NULL DEFAULT true,
    "enableIeltsPracticeMode" BOOLEAN NOT NULL DEFAULT true,
    "enableExamNotes" BOOLEAN NOT NULL DEFAULT true,
    "maxUploadSizeMb" INTEGER NOT NULL DEFAULT 30,
    "driveEnabled" BOOLEAN NOT NULL DEFAULT false,
    "driveClientId" TEXT NOT NULL DEFAULT '',
    "driveClientSecretEnc" TEXT NOT NULL DEFAULT '',
    "driveRefreshTokenEnc" TEXT NOT NULL DEFAULT '',
    "driveAccountEmail" TEXT NOT NULL DEFAULT '',
    "driveVideosFolderId" TEXT NOT NULL DEFAULT '',
    "driveDocumentsFolderId" TEXT NOT NULL DEFAULT '',
    "driveThresholdMb" INTEGER NOT NULL DEFAULT 30,
    "driveMaxUploadSizeMb" INTEGER NOT NULL DEFAULT 300,
    "emailVerificationMode" TEXT NOT NULL DEFAULT 'soft',
    "emailTemplatesJson" TEXT NOT NULL DEFAULT '',
    "maintenanceMessage" TEXT NOT NULL DEFAULT '',
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_SiteSetting" ("accentColor", "allowSelfRegistration", "announcementBanner", "announcementTone", "borderRadius", "brandName", "brandTagline", "defaultColorMode", "defaultJoinEnabled", "defaultNewCardsPerDay", "defaultVoiceAccent", "driveAccountEmail", "driveClientId", "driveClientSecretEnc", "driveDocumentsFolderId", "driveEnabled", "driveMaxUploadSizeMb", "driveRefreshTokenEnc", "driveThresholdMb", "driveVideosFolderId", "emailTemplatesJson", "emailVerificationMode", "enableExamNotes", "enableIeltsPracticeMode", "enableVocabSection", "faviconFileId", "fontScale", "id", "logoFileId", "maintenanceMessage", "maxUploadSizeMb", "navAdminLabel", "navClassroomsLabel", "navDashboardLabel", "navExercisesLabel", "navGradingLabel", "navIeltsLabel", "navMaterialsLabel", "navScheduleLabel", "navVocabLabel", "primaryColor", "secondaryColor", "updatedAt") SELECT "accentColor", "allowSelfRegistration", "announcementBanner", "announcementTone", "borderRadius", "brandName", "brandTagline", "defaultColorMode", "defaultJoinEnabled", "defaultNewCardsPerDay", "defaultVoiceAccent", "driveAccountEmail", "driveClientId", "driveClientSecretEnc", "driveDocumentsFolderId", "driveEnabled", "driveMaxUploadSizeMb", "driveRefreshTokenEnc", "driveThresholdMb", "driveVideosFolderId", "emailTemplatesJson", "emailVerificationMode", "enableExamNotes", "enableIeltsPracticeMode", "enableVocabSection", "faviconFileId", "fontScale", "id", "logoFileId", "maintenanceMessage", "maxUploadSizeMb", "navAdminLabel", "navClassroomsLabel", "navDashboardLabel", "navExercisesLabel", "navGradingLabel", "navIeltsLabel", "navMaterialsLabel", "navScheduleLabel", "navVocabLabel", "primaryColor", "secondaryColor", "updatedAt" FROM "SiteSetting";
DROP TABLE "SiteSetting";
ALTER TABLE "new_SiteSetting" RENAME TO "SiteSetting";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

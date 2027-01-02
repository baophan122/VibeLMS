-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AnnouncementComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "announcementId" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnnouncementComment_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AnnouncementComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AnnouncementComment" ("announcementId", "authorId", "body", "createdAt", "id") SELECT "announcementId", "authorId", "body", "createdAt", "id" FROM "AnnouncementComment";
DROP TABLE "AnnouncementComment";
ALTER TABLE "new_AnnouncementComment" RENAME TO "AnnouncementComment";
CREATE INDEX "AnnouncementComment_announcementId_createdAt_idx" ON "AnnouncementComment"("announcementId", "createdAt");
CREATE INDEX "AnnouncementComment_authorId_idx" ON "AnnouncementComment"("authorId");
CREATE TABLE "new_IeltsAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "testId" TEXT NOT NULL,
    "assignmentId" TEXT,
    "studentId" TEXT NOT NULL,
    "ownerTeacherId" TEXT,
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
    CONSTRAINT "IeltsAttempt_ownerTeacherId_fkey" FOREIGN KEY ("ownerTeacherId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "IeltsAttempt_correctedFileId_fkey" FOREIGN KEY ("correctedFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_IeltsAttempt" ("assignmentId", "attemptNumber", "correctedFileId", "currentSkill", "expiresAt", "gradedAt", "gradedById", "highlightsJson", "id", "listeningAudioPlayed", "listeningBand", "listeningPlayedGroupIdsJson", "listeningRaw", "mode", "overallBand", "overallFeedback", "readingBand", "readingRaw", "rubricScoresJson", "sectionDeadlinesJson", "sectionStartedAt", "speakingBand", "startedAt", "status", "studentId", "submittedAt", "testId", "updatedAt", "writingBand", "writingT1Band", "writingT2Band") SELECT "assignmentId", "attemptNumber", "correctedFileId", "currentSkill", "expiresAt", "gradedAt", "gradedById", "highlightsJson", "id", "listeningAudioPlayed", "listeningBand", "listeningPlayedGroupIdsJson", "listeningRaw", "mode", "overallBand", "overallFeedback", "readingBand", "readingRaw", "rubricScoresJson", "sectionDeadlinesJson", "sectionStartedAt", "speakingBand", "startedAt", "status", "studentId", "submittedAt", "testId", "updatedAt", "writingBand", "writingT1Band", "writingT2Band" FROM "IeltsAttempt";
DROP TABLE "IeltsAttempt";
ALTER TABLE "new_IeltsAttempt" RENAME TO "IeltsAttempt";
CREATE INDEX "IeltsAttempt_studentId_status_idx" ON "IeltsAttempt"("studentId", "status");
CREATE INDEX "IeltsAttempt_studentId_startedAt_idx" ON "IeltsAttempt"("studentId", "startedAt");
CREATE INDEX "IeltsAttempt_testId_status_idx" ON "IeltsAttempt"("testId", "status");
CREATE INDEX "IeltsAttempt_status_submittedAt_idx" ON "IeltsAttempt"("status", "submittedAt");
CREATE INDEX "IeltsAttempt_status_gradedAt_idx" ON "IeltsAttempt"("status", "gradedAt");
CREATE INDEX "IeltsAttempt_gradedById_idx" ON "IeltsAttempt"("gradedById");
CREATE INDEX "IeltsAttempt_ownerTeacherId_idx" ON "IeltsAttempt"("ownerTeacherId");
CREATE INDEX "IeltsAttempt_correctedFileId_idx" ON "IeltsAttempt"("correctedFileId");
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
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "enableVocabSection" BOOLEAN NOT NULL DEFAULT true,
    "enableIeltsPracticeMode" BOOLEAN NOT NULL DEFAULT true,
    "enableExamNotes" BOOLEAN NOT NULL DEFAULT true,
    "enableAudioTranscription" BOOLEAN NOT NULL DEFAULT true,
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
INSERT INTO "new_SiteSetting" ("accentColor", "allowSelfRegistration", "announcementBanner", "announcementTone", "borderRadius", "brandName", "brandTagline", "defaultColorMode", "defaultJoinEnabled", "defaultNewCardsPerDay", "defaultVoiceAccent", "driveAccountEmail", "driveClientId", "driveClientSecretEnc", "driveDocumentsFolderId", "driveEnabled", "driveMaxUploadSizeMb", "driveRefreshTokenEnc", "driveThresholdMb", "driveVideosFolderId", "emailTemplatesJson", "emailVerificationMode", "enableAudioTranscription", "enableExamNotes", "enableIeltsPracticeMode", "enableVocabSection", "faviconFileId", "fontScale", "id", "logoFileId", "maintenanceMessage", "maxUploadSizeMb", "navAdminLabel", "navClassroomsLabel", "navDashboardLabel", "navExercisesLabel", "navGradingLabel", "navIeltsLabel", "navMaterialsLabel", "navScheduleLabel", "navVocabLabel", "primaryColor", "secondaryColor", "updatedAt") SELECT "accentColor", "allowSelfRegistration", "announcementBanner", "announcementTone", "borderRadius", "brandName", "brandTagline", "defaultColorMode", "defaultJoinEnabled", "defaultNewCardsPerDay", "defaultVoiceAccent", "driveAccountEmail", "driveClientId", "driveClientSecretEnc", "driveDocumentsFolderId", "driveEnabled", "driveMaxUploadSizeMb", "driveRefreshTokenEnc", "driveThresholdMb", "driveVideosFolderId", "emailTemplatesJson", "emailVerificationMode", "enableAudioTranscription", "enableExamNotes", "enableIeltsPracticeMode", "enableVocabSection", "faviconFileId", "fontScale", "id", "logoFileId", "maintenanceMessage", "maxUploadSizeMb", "navAdminLabel", "navClassroomsLabel", "navDashboardLabel", "navExercisesLabel", "navGradingLabel", "navIeltsLabel", "navMaterialsLabel", "navScheduleLabel", "navVocabLabel", "primaryColor", "secondaryColor", "updatedAt" FROM "SiteSetting";
DROP TABLE "SiteSetting";
ALTER TABLE "new_SiteSetting" RENAME TO "SiteSetting";
CREATE TABLE "new_StudentNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "authorId" TEXT,
    "content" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StudentNote_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudentNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_StudentNote" ("authorId", "content", "createdAt", "id", "studentId", "updatedAt") SELECT "authorId", "content", "createdAt", "id", "studentId", "updatedAt" FROM "StudentNote";
DROP TABLE "StudentNote";
ALTER TABLE "new_StudentNote" RENAME TO "StudentNote";
CREATE INDEX "StudentNote_studentId_createdAt_idx" ON "StudentNote"("studentId", "createdAt");
CREATE INDEX "StudentNote_authorId_idx" ON "StudentNote"("authorId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Assignment_dueAt_idx" ON "Assignment"("dueAt");

-- CreateIndex
CREATE INDEX "AuthToken_userId_type_createdAt_idx" ON "AuthToken"("userId", "type", "createdAt");

-- CreateIndex
CREATE INDEX "Classroom_teacherId_isArchived_createdAt_idx" ON "Classroom"("teacherId", "isArchived", "createdAt");

-- CreateIndex
CREATE INDEX "ExerciseSubmission_studentId_status_gradedAt_idx" ON "ExerciseSubmission"("studentId", "status", "gradedAt");

-- CreateIndex
CREATE INDEX "ExerciseSubmission_status_gradedAt_idx" ON "ExerciseSubmission"("status", "gradedAt");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "VocabDeck_visibility_updatedAt_idx" ON "VocabDeck"("visibility", "updatedAt");

-- CreateIndex
CREATE INDEX "VocabReviewLog_userId_cardId_reviewedAt_idx" ON "VocabReviewLog"("userId", "cardId", "reviewedAt");

-- Deduplicate any pre-existing duplicate PENDING join/switch requests before creating the partial unique index
-- (keeps the newest PENDING row per (studentId, toClassroomId, kind), breaking ties by id)
DELETE FROM "ClassroomRequest"
WHERE "status" = 'PENDING'
  AND EXISTS (
    SELECT 1
    FROM "ClassroomRequest" AS newer
    WHERE newer."status" = 'PENDING'
      AND newer."studentId" = "ClassroomRequest"."studentId"
      AND newer."toClassroomId" = "ClassroomRequest"."toClassroomId"
      AND newer."kind" = "ClassroomRequest"."kind"
      AND (
        newer."createdAt" > "ClassroomRequest"."createdAt"
        OR (newer."createdAt" = "ClassroomRequest"."createdAt" AND newer."id" > "ClassroomRequest"."id")
      )
  );

-- #3 Partial unique index preventing duplicate PENDING join/switch requests
CREATE UNIQUE INDEX "ClassroomRequest_studentId_toClassroomId_kind_pending_key"
ON "ClassroomRequest"("studentId", "toClassroomId", "kind")
WHERE "status" = 'PENDING';

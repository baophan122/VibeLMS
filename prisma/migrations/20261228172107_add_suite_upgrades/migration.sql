-- AlterTable
ALTER TABLE "IeltsSection" ADD COLUMN "transcript" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN "targetBand" REAL;

-- CreateTable
CREATE TABLE "FeedbackSnippet" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'GRAMMAR',
    "comment" TEXT NOT NULL,
    "suggestion" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FeedbackSnippet_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AnnouncementComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "announcementId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnnouncementComment_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AnnouncementComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Annotation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "submissionId" TEXT,
    "ieltsAttemptId" TEXT,
    "targetKey" TEXT NOT NULL,
    "startOffset" INTEGER,
    "endOffset" INTEGER,
    "quoteText" TEXT,
    "audioTimeSec" REAL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'MINOR',
    "comment" TEXT NOT NULL,
    "suggestion" TEXT,
    "replyAudioFileId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Annotation_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Annotation_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ExerciseSubmission" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Annotation_ieltsAttemptId_fkey" FOREIGN KEY ("ieltsAttemptId") REFERENCES "IeltsAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Annotation_replyAudioFileId_fkey" FOREIGN KEY ("replyAudioFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Annotation" ("audioTimeSec", "authorId", "category", "comment", "createdAt", "endOffset", "id", "ieltsAttemptId", "quoteText", "severity", "startOffset", "submissionId", "suggestion", "targetKey") SELECT "audioTimeSec", "authorId", "category", "comment", "createdAt", "endOffset", "id", "ieltsAttemptId", "quoteText", "severity", "startOffset", "submissionId", "suggestion", "targetKey" FROM "Annotation";
DROP TABLE "Annotation";
ALTER TABLE "new_Annotation" RENAME TO "Annotation";
CREATE INDEX "Annotation_submissionId_targetKey_idx" ON "Annotation"("submissionId", "targetKey");
CREATE INDEX "Annotation_ieltsAttemptId_targetKey_idx" ON "Annotation"("ieltsAttemptId", "targetKey");
CREATE TABLE "new_SiteSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "brandName" TEXT NOT NULL DEFAULT 'VibeLMS',
    "brandTagline" TEXT NOT NULL DEFAULT 'English & IELTS',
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
    "navClassroomsLabel" TEXT NOT NULL DEFAULT 'Classrooms',
    "navExercisesLabel" TEXT NOT NULL DEFAULT 'Exercises',
    "navGradingLabel" TEXT NOT NULL DEFAULT 'Grading Queue',
    "navIeltsLabel" TEXT NOT NULL DEFAULT 'IELTS Practice',
    "navVocabLabel" TEXT NOT NULL DEFAULT 'Vocabulary',
    "navMaterialsLabel" TEXT NOT NULL DEFAULT 'Materials',
    "navProgressLabel" TEXT NOT NULL DEFAULT 'My Progress',
    "navAdminLabel" TEXT NOT NULL DEFAULT 'Admin Console',
    "allowSelfRegistration" BOOLEAN NOT NULL DEFAULT true,
    "defaultJoinEnabled" BOOLEAN NOT NULL DEFAULT true,
    "defaultNewCardsPerDay" INTEGER NOT NULL DEFAULT 15,
    "defaultVoiceAccent" TEXT NOT NULL DEFAULT 'gb',
    "enableVocabSection" BOOLEAN NOT NULL DEFAULT true,
    "enableIeltsPracticeMode" BOOLEAN NOT NULL DEFAULT true,
    "enableExamNotes" BOOLEAN NOT NULL DEFAULT true,
    "maxUploadSizeMb" INTEGER NOT NULL DEFAULT 25,
    "maintenanceMessage" TEXT NOT NULL DEFAULT '',
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_SiteSetting" ("accentColor", "allowSelfRegistration", "announcementBanner", "announcementTone", "borderRadius", "brandName", "brandTagline", "defaultColorMode", "defaultJoinEnabled", "defaultNewCardsPerDay", "defaultVoiceAccent", "enableExamNotes", "enableIeltsPracticeMode", "enableVocabSection", "faviconFileId", "fontScale", "id", "logoFileId", "maintenanceMessage", "maxUploadSizeMb", "navAdminLabel", "navClassroomsLabel", "navDashboardLabel", "navExercisesLabel", "navGradingLabel", "navIeltsLabel", "navProgressLabel", "navVocabLabel", "primaryColor", "secondaryColor", "updatedAt") SELECT "accentColor", "allowSelfRegistration", "announcementBanner", "announcementTone", "borderRadius", "brandName", "brandTagline", "defaultColorMode", "defaultJoinEnabled", "defaultNewCardsPerDay", "defaultVoiceAccent", "enableExamNotes", "enableIeltsPracticeMode", "enableVocabSection", "faviconFileId", "fontScale", "id", "logoFileId", "maintenanceMessage", "maxUploadSizeMb", "navAdminLabel", "navClassroomsLabel", "navDashboardLabel", "navExercisesLabel", "navGradingLabel", "navIeltsLabel", "navProgressLabel", "navVocabLabel", "primaryColor", "secondaryColor", "updatedAt" FROM "SiteSetting";
DROP TABLE "SiteSetting";
ALTER TABLE "new_SiteSetting" RENAME TO "SiteSetting";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "FeedbackSnippet_authorId_category_idx" ON "FeedbackSnippet"("authorId", "category");

-- CreateIndex
CREATE INDEX "AnnouncementComment_announcementId_createdAt_idx" ON "AnnouncementComment"("announcementId", "createdAt");

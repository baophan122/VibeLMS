-- CreateTable
CREATE TABLE "AudioTranscript" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fileAssetId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "fullText" TEXT NOT NULL DEFAULT '',
    "segmentsJson" TEXT NOT NULL DEFAULT '[]',
    "durationSec" REAL,
    "errorMessage" TEXT,
    "editedByTeacher" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AudioTranscript_fileAssetId_fkey" FOREIGN KEY ("fileAssetId") REFERENCES "FileAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
INSERT INTO "new_SiteSetting" ("accentColor", "allowSelfRegistration", "announcementBanner", "announcementTone", "borderRadius", "brandName", "brandTagline", "defaultColorMode", "defaultJoinEnabled", "defaultNewCardsPerDay", "defaultVoiceAccent", "driveAccountEmail", "driveClientId", "driveClientSecretEnc", "driveDocumentsFolderId", "driveEnabled", "driveMaxUploadSizeMb", "driveRefreshTokenEnc", "driveThresholdMb", "driveVideosFolderId", "emailTemplatesJson", "emailVerificationMode", "enableExamNotes", "enableIeltsPracticeMode", "enableVocabSection", "faviconFileId", "fontScale", "id", "logoFileId", "maintenanceMessage", "maxUploadSizeMb", "navAdminLabel", "navClassroomsLabel", "navDashboardLabel", "navExercisesLabel", "navGradingLabel", "navIeltsLabel", "navMaterialsLabel", "navScheduleLabel", "navVocabLabel", "primaryColor", "secondaryColor", "updatedAt") SELECT "accentColor", "allowSelfRegistration", "announcementBanner", "announcementTone", "borderRadius", "brandName", "brandTagline", "defaultColorMode", "defaultJoinEnabled", "defaultNewCardsPerDay", "defaultVoiceAccent", "driveAccountEmail", "driveClientId", "driveClientSecretEnc", "driveDocumentsFolderId", "driveEnabled", "driveMaxUploadSizeMb", "driveRefreshTokenEnc", "driveThresholdMb", "driveVideosFolderId", "emailTemplatesJson", "emailVerificationMode", "enableExamNotes", "enableIeltsPracticeMode", "enableVocabSection", "faviconFileId", "fontScale", "id", "logoFileId", "maintenanceMessage", "maxUploadSizeMb", "navAdminLabel", "navClassroomsLabel", "navDashboardLabel", "navExercisesLabel", "navGradingLabel", "navIeltsLabel", "navMaterialsLabel", "navScheduleLabel", "navVocabLabel", "primaryColor", "secondaryColor", "updatedAt" FROM "SiteSetting";
DROP TABLE "SiteSetting";
ALTER TABLE "new_SiteSetting" RENAME TO "SiteSetting";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "AudioTranscript_fileAssetId_key" ON "AudioTranscript"("fileAssetId");

-- CreateIndex
CREATE INDEX "AudioTranscript_status_updatedAt_idx" ON "AudioTranscript"("status", "updatedAt");

-- AlterTable
ALTER TABLE "IeltsAttempt" ADD COLUMN "listeningPlayedGroupIdsJson" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_IeltsSection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "testId" TEXT NOT NULL,
    "skill" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "durationSec" INTEGER NOT NULL,
    "audioMode" TEXT NOT NULL DEFAULT 'SINGLE',
    "audioFileId" TEXT,
    "instructions" TEXT NOT NULL DEFAULT '',
    "transcript" TEXT,
    CONSTRAINT "IeltsSection_testId_fkey" FOREIGN KEY ("testId") REFERENCES "IeltsTest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IeltsSection_audioFileId_fkey" FOREIGN KEY ("audioFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_IeltsSection" ("audioFileId", "durationSec", "id", "instructions", "orderIndex", "skill", "testId", "transcript") SELECT "audioFileId", "durationSec", "id", "instructions", "orderIndex", "skill", "testId", "transcript" FROM "IeltsSection";
DROP TABLE "IeltsSection";
ALTER TABLE "new_IeltsSection" RENAME TO "IeltsSection";
CREATE INDEX "IeltsSection_testId_orderIndex_idx" ON "IeltsSection"("testId", "orderIndex");
CREATE UNIQUE INDEX "IeltsSection_testId_skill_key" ON "IeltsSection"("testId", "skill");
CREATE TABLE "new_QuestionGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "exerciseId" TEXT,
    "ieltsSectionId" TEXT,
    "orderIndex" INTEGER NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "instructions" TEXT NOT NULL DEFAULT '',
    "passageText" TEXT,
    "mediaFileId" TEXT,
    "audioFileId" TEXT,
    "promptMetaJson" TEXT,
    CONSTRAINT "QuestionGroup_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuestionGroup_ieltsSectionId_fkey" FOREIGN KEY ("ieltsSectionId") REFERENCES "IeltsSection" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuestionGroup_mediaFileId_fkey" FOREIGN KEY ("mediaFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "QuestionGroup_audioFileId_fkey" FOREIGN KEY ("audioFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_QuestionGroup" ("exerciseId", "id", "ieltsSectionId", "instructions", "mediaFileId", "orderIndex", "passageText", "promptMetaJson", "title") SELECT "exerciseId", "id", "ieltsSectionId", "instructions", "mediaFileId", "orderIndex", "passageText", "promptMetaJson", "title" FROM "QuestionGroup";
DROP TABLE "QuestionGroup";
ALTER TABLE "new_QuestionGroup" RENAME TO "QuestionGroup";
CREATE INDEX "QuestionGroup_exerciseId_orderIndex_idx" ON "QuestionGroup"("exerciseId", "orderIndex");
CREATE INDEX "QuestionGroup_ieltsSectionId_orderIndex_idx" ON "QuestionGroup"("ieltsSectionId", "orderIndex");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

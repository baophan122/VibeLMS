-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "audienceScope" TEXT NOT NULL DEFAULT 'ALL',
    "audienceClassroomId" TEXT,
    "audienceStudentId" TEXT,
    "isWorksheet" BOOLEAN NOT NULL DEFAULT false,
    "worksheetFileId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Exercise_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Exercise_audienceClassroomId_fkey" FOREIGN KEY ("audienceClassroomId") REFERENCES "Classroom" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Exercise_audienceStudentId_fkey" FOREIGN KEY ("audienceStudentId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Exercise_worksheetFileId_fkey" FOREIGN KEY ("worksheetFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Exercise" ("authorId", "createdAt", "description", "id", "instructions", "isWorksheet", "kind", "level", "skill", "status", "title", "updatedAt", "worksheetFileId") SELECT "authorId", "createdAt", "description", "id", "instructions", "isWorksheet", "kind", "level", "skill", "status", "title", "updatedAt", "worksheetFileId" FROM "Exercise";
DROP TABLE "Exercise";
ALTER TABLE "new_Exercise" RENAME TO "Exercise";
CREATE INDEX "Exercise_authorId_status_idx" ON "Exercise"("authorId", "status");
CREATE INDEX "Exercise_skill_idx" ON "Exercise"("skill");
CREATE INDEX "Exercise_audienceScope_audienceClassroomId_idx" ON "Exercise"("audienceScope", "audienceClassroomId");
CREATE INDEX "Exercise_audienceStudentId_idx" ON "Exercise"("audienceStudentId");
CREATE TABLE "new_IeltsTest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "module" TEXT NOT NULL DEFAULT 'ACADEMIC',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "audienceScope" TEXT NOT NULL DEFAULT 'ALL',
    "audienceClassroomId" TEXT,
    "audienceStudentId" TEXT,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IeltsTest_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "IeltsTest_audienceClassroomId_fkey" FOREIGN KEY ("audienceClassroomId") REFERENCES "Classroom" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "IeltsTest_audienceStudentId_fkey" FOREIGN KEY ("audienceStudentId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_IeltsTest" ("authorId", "createdAt", "description", "id", "isTemplate", "module", "status", "title", "updatedAt") SELECT "authorId", "createdAt", "description", "id", "isTemplate", "module", "status", "title", "updatedAt" FROM "IeltsTest";
DROP TABLE "IeltsTest";
ALTER TABLE "new_IeltsTest" RENAME TO "IeltsTest";
CREATE INDEX "IeltsTest_authorId_status_idx" ON "IeltsTest"("authorId", "status");
CREATE INDEX "IeltsTest_module_status_idx" ON "IeltsTest"("module", "status");
CREATE INDEX "IeltsTest_audienceScope_audienceClassroomId_idx" ON "IeltsTest"("audienceScope", "audienceClassroomId");
CREATE INDEX "IeltsTest_audienceStudentId_idx" ON "IeltsTest"("audienceStudentId");
CREATE TABLE "new_LearningMaterial" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "topicTag" TEXT NOT NULL DEFAULT 'General',
    "kind" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'ALL',
    "classroomId" TEXT,
    "targetStudentId" TEXT,
    "uploaderId" TEXT NOT NULL,
    "fileAssetId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LearningMaterial_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LearningMaterial_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "LearningMaterial_targetStudentId_fkey" FOREIGN KEY ("targetStudentId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "LearningMaterial_fileAssetId_fkey" FOREIGN KEY ("fileAssetId") REFERENCES "FileAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_LearningMaterial" ("classroomId", "createdAt", "description", "fileAssetId", "id", "kind", "title", "topicTag", "updatedAt", "uploaderId", "visibility") SELECT "classroomId", "createdAt", "description", "fileAssetId", "id", "kind", "title", "topicTag", "updatedAt", "uploaderId", "visibility" FROM "LearningMaterial";
DROP TABLE "LearningMaterial";
ALTER TABLE "new_LearningMaterial" RENAME TO "LearningMaterial";
CREATE UNIQUE INDEX "LearningMaterial_fileAssetId_key" ON "LearningMaterial"("fileAssetId");
CREATE INDEX "LearningMaterial_classroomId_createdAt_idx" ON "LearningMaterial"("classroomId", "createdAt");
CREATE INDEX "LearningMaterial_targetStudentId_idx" ON "LearningMaterial"("targetStudentId");
CREATE INDEX "LearningMaterial_visibility_createdAt_idx" ON "LearningMaterial"("visibility", "createdAt");
CREATE INDEX "LearningMaterial_kind_idx" ON "LearningMaterial"("kind");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'STUDENT',
    "avatarColor" TEXT NOT NULL DEFAULT '#1D4E89',
    "avatarFileId" TEXT,
    "bio" TEXT NOT NULL DEFAULT '',
    "targetBand" REAL,
    "teacherCode" TEXT,
    "assignedTeacherId" TEXT,
    "ieltsAccessEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lastSeenAt" DATETIME,
    "weeklyReviewGoal" INTEGER NOT NULL DEFAULT 50,
    "weeklyDaysGoal" INTEGER NOT NULL DEFAULT 5,
    "emailVerifiedAt" DATETIME,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "User_assignedTeacherId_fkey" FOREIGN KEY ("assignedTeacherId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_avatarFileId_fkey" FOREIGN KEY ("avatarFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_User" ("assignedTeacherId", "avatarColor", "avatarFileId", "bio", "createdAt", "email", "emailVerifiedAt", "id", "isActive", "lastSeenAt", "name", "passwordHash", "role", "targetBand", "teacherCode", "updatedAt", "weeklyDaysGoal", "weeklyReviewGoal") SELECT "assignedTeacherId", "avatarColor", "avatarFileId", "bio", "createdAt", "email", "emailVerifiedAt", "id", "isActive", "lastSeenAt", "name", "passwordHash", "role", "targetBand", "teacherCode", "updatedAt", "weeklyDaysGoal", "weeklyReviewGoal" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_avatarFileId_key" ON "User"("avatarFileId");
CREATE UNIQUE INDEX "User_teacherCode_key" ON "User"("teacherCode");
CREATE INDEX "User_role_isActive_idx" ON "User"("role", "isActive");
CREATE INDEX "User_role_lastSeenAt_idx" ON "User"("role", "lastSeenAt");
CREATE INDEX "User_assignedTeacherId_idx" ON "User"("assignedTeacherId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

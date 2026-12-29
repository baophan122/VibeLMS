-- CreateTable
CREATE TABLE "ClassroomRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fromClassroomId" TEXT,
    "toClassroomId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "note" TEXT NOT NULL DEFAULT '',
    "reviewedById" TEXT,
    "reviewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClassroomRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClassroomRequest_fromClassroomId_fkey" FOREIGN KEY ("fromClassroomId") REFERENCES "Classroom" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ClassroomRequest_toClassroomId_fkey" FOREIGN KEY ("toClassroomId") REFERENCES "Classroom" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClassroomRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Assignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classroomId" TEXT,
    "assignedById" TEXT,
    "targetScope" TEXT NOT NULL DEFAULT 'CLASSROOM',
    "targetStudentId" TEXT,
    "exerciseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL DEFAULT '',
    "openAt" DATETIME,
    "dueAt" DATETIME,
    "timeLimitMin" INTEGER,
    "maxAttempts" INTEGER NOT NULL DEFAULT 1,
    "allowLate" BOOLEAN NOT NULL DEFAULT true,
    "showAnswerKey" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Assignment_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Assignment_targetStudentId_fkey" FOREIGN KEY ("targetStudentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assignment_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Assignment" ("allowLate", "classroomId", "createdAt", "dueAt", "exerciseId", "id", "instructions", "maxAttempts", "openAt", "showAnswerKey", "timeLimitMin", "title", "updatedAt") SELECT "allowLate", "classroomId", "createdAt", "dueAt", "exerciseId", "id", "instructions", "maxAttempts", "openAt", "showAnswerKey", "timeLimitMin", "title", "updatedAt" FROM "Assignment";
DROP TABLE "Assignment";
ALTER TABLE "new_Assignment" RENAME TO "Assignment";
CREATE INDEX "Assignment_classroomId_dueAt_idx" ON "Assignment"("classroomId", "dueAt");
CREATE INDEX "Assignment_assignedById_targetScope_idx" ON "Assignment"("assignedById", "targetScope");
CREATE INDEX "Assignment_targetStudentId_idx" ON "Assignment"("targetStudentId");
CREATE INDEX "Assignment_exerciseId_idx" ON "Assignment"("exerciseId");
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
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "User_assignedTeacherId_fkey" FOREIGN KEY ("assignedTeacherId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_avatarFileId_fkey" FOREIGN KEY ("avatarFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_User" ("avatarColor", "avatarFileId", "bio", "createdAt", "email", "id", "isActive", "name", "passwordHash", "role", "targetBand", "updatedAt") SELECT "avatarColor", "avatarFileId", "bio", "createdAt", "email", "id", "isActive", "name", "passwordHash", "role", "targetBand", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_avatarFileId_key" ON "User"("avatarFileId");
CREATE UNIQUE INDEX "User_teacherCode_key" ON "User"("teacherCode");
CREATE INDEX "User_role_isActive_idx" ON "User"("role", "isActive");
CREATE INDEX "User_assignedTeacherId_idx" ON "User"("assignedTeacherId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "ClassroomRequest_status_kind_createdAt_idx" ON "ClassroomRequest"("status", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "ClassroomRequest_toClassroomId_status_idx" ON "ClassroomRequest"("toClassroomId", "status");

-- CreateIndex
CREATE INDEX "ClassroomRequest_studentId_status_idx" ON "ClassroomRequest"("studentId", "status");


-- Backfill unique teacher codes for existing teachers and administrators
UPDATE "User"
SET "teacherCode" = 'TCH-' || UPPER(SUBSTR("id", -6))
WHERE "role" IN ('TEACHER', 'ADMIN') AND "teacherCode" IS NULL;

-- Update untouched default brand tagline to neutral English Learning positioning
UPDATE "SiteSetting"
SET "brandTagline" = 'English Learning'
WHERE "brandTagline" = 'English & IELTS';

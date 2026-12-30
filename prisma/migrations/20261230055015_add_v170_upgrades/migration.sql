-- CreateTable
CREATE TABLE "SessionAttendance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PRESENT',
    "durationMinutes" INTEGER,
    "note" TEXT NOT NULL DEFAULT '',
    "markedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SessionAttendance_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassroomSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SessionAttendance_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SessionAttendance_markedById_fkey" FOREIGN KEY ("markedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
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
INSERT INTO "new_ClassroomSession" ("classroomId", "createdAt", "creatorId", "description", "endsAt", "id", "location", "meetingUrl", "startsAt", "title", "updatedAt") SELECT "classroomId", "createdAt", "creatorId", "description", "endsAt", "id", "location", "meetingUrl", "startsAt", "title", "updatedAt" FROM "ClassroomSession";
DROP TABLE "ClassroomSession";
ALTER TABLE "new_ClassroomSession" RENAME TO "ClassroomSession";
CREATE INDEX "ClassroomSession_classroomId_startsAt_idx" ON "ClassroomSession"("classroomId", "startsAt");
CREATE INDEX "ClassroomSession_studentId_startsAt_idx" ON "ClassroomSession"("studentId", "startsAt");
CREATE INDEX "ClassroomSession_creatorId_startsAt_idx" ON "ClassroomSession"("creatorId", "startsAt");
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
    "lastSeenAt" DATETIME,
    "weeklyReviewGoal" INTEGER NOT NULL DEFAULT 50,
    "weeklyDaysGoal" INTEGER NOT NULL DEFAULT 5,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "User_assignedTeacherId_fkey" FOREIGN KEY ("assignedTeacherId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_avatarFileId_fkey" FOREIGN KEY ("avatarFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_User" ("assignedTeacherId", "avatarColor", "avatarFileId", "bio", "createdAt", "email", "id", "isActive", "lastSeenAt", "name", "passwordHash", "role", "targetBand", "teacherCode", "updatedAt") SELECT "assignedTeacherId", "avatarColor", "avatarFileId", "bio", "createdAt", "email", "id", "isActive", "lastSeenAt", "name", "passwordHash", "role", "targetBand", "teacherCode", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_avatarFileId_key" ON "User"("avatarFileId");
CREATE UNIQUE INDEX "User_teacherCode_key" ON "User"("teacherCode");
CREATE INDEX "User_role_isActive_idx" ON "User"("role", "isActive");
CREATE INDEX "User_role_lastSeenAt_idx" ON "User"("role", "lastSeenAt");
CREATE INDEX "User_assignedTeacherId_idx" ON "User"("assignedTeacherId");
CREATE TABLE "new_VocabDeck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "classroomId" TEXT,
    "targetStudentId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "levelLabel" TEXT NOT NULL DEFAULT 'Band 6.5–7.5',
    "topicTag" TEXT NOT NULL DEFAULT 'Academic',
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "newCardsPerDay" INTEGER NOT NULL DEFAULT 15,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VocabDeck_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabDeck_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "VocabDeck_targetStudentId_fkey" FOREIGN KEY ("targetStudentId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_VocabDeck" ("authorId", "classroomId", "createdAt", "description", "id", "levelLabel", "newCardsPerDay", "title", "topicTag", "updatedAt", "visibility") SELECT "authorId", "classroomId", "createdAt", "description", "id", "levelLabel", "newCardsPerDay", "title", "topicTag", "updatedAt", "visibility" FROM "VocabDeck";
DROP TABLE "VocabDeck";
ALTER TABLE "new_VocabDeck" RENAME TO "VocabDeck";
CREATE INDEX "VocabDeck_authorId_visibility_idx" ON "VocabDeck"("authorId", "visibility");
CREATE INDEX "VocabDeck_classroomId_idx" ON "VocabDeck"("classroomId");
CREATE INDEX "VocabDeck_targetStudentId_idx" ON "VocabDeck"("targetStudentId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "SessionAttendance_studentId_createdAt_idx" ON "SessionAttendance"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "SessionAttendance_sessionId_idx" ON "SessionAttendance"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "SessionAttendance_sessionId_studentId_key" ON "SessionAttendance"("sessionId", "studentId");

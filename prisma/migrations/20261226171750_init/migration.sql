-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'STUDENT',
    "avatarColor" TEXT NOT NULL DEFAULT '#1D4E89',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FileAsset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "uploaderId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "durationSec" REAL,
    "checksum" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FileAsset_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Classroom" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teacherId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "levelLabel" TEXT NOT NULL DEFAULT 'Target Band 6.5-7.5',
    "accentColor" TEXT NOT NULL DEFAULT '#1D4E89',
    "joinCode" TEXT NOT NULL,
    "joinEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Classroom_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClassroomMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classroomId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClassroomMember_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClassroomMember_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classroomId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Announcement_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Announcement_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Exercise" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "skill" TEXT NOT NULL DEFAULT 'GRAMMAR',
    "level" TEXT NOT NULL DEFAULT 'B2 / Band 6.5',
    "instructions" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "isWorksheet" BOOLEAN NOT NULL DEFAULT false,
    "worksheetFileId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Exercise_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Exercise_worksheetFileId_fkey" FOREIGN KEY ("worksheetFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "QuestionGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "exerciseId" TEXT,
    "ieltsSectionId" TEXT,
    "orderIndex" INTEGER NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "instructions" TEXT NOT NULL DEFAULT '',
    "passageText" TEXT,
    "mediaFileId" TEXT,
    "promptMetaJson" TEXT,
    CONSTRAINT "QuestionGroup_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuestionGroup_ieltsSectionId_fkey" FOREIGN KEY ("ieltsSectionId") REFERENCES "IeltsSection" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuestionGroup_mediaFileId_fkey" FOREIGN KEY ("mediaFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "groupId" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "questionNumber" INTEGER,
    "type" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "optionsJson" TEXT,
    "acceptedAnswersJson" TEXT,
    "maxWords" INTEGER,
    "points" REAL NOT NULL DEFAULT 1,
    "explanation" TEXT,
    CONSTRAINT "Question_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "QuestionGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Assignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classroomId" TEXT NOT NULL,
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
    CONSTRAINT "Assignment_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ExerciseSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assignmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME,
    "submittedAt" DATETIME,
    "gradedAt" DATETIME,
    "gradedById" TEXT,
    "objectiveScore" REAL,
    "objectiveMax" REAL,
    "manualScore" REAL,
    "manualMax" REAL,
    "overallScore" REAL,
    "maxScore" REAL,
    "rubricScoresJson" TEXT,
    "overallFeedback" TEXT,
    "attachedFileId" TEXT,
    "correctedFileId" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ExerciseSubmission_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExerciseSubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ExerciseSubmission_gradedById_fkey" FOREIGN KEY ("gradedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ExerciseSubmission_attachedFileId_fkey" FOREIGN KEY ("attachedFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ExerciseSubmission_correctedFileId_fkey" FOREIGN KEY ("correctedFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SubmissionAnswer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "submissionId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "responseText" TEXT,
    "selectedOptionsJson" TEXT,
    "fileAssetId" TEXT,
    "autoIsCorrect" BOOLEAN,
    "autoScore" REAL,
    "overrideScore" REAL,
    "overrideNote" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SubmissionAnswer_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ExerciseSubmission" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SubmissionAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SubmissionAnswer_fileAssetId_fkey" FOREIGN KEY ("fileAssetId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IeltsTest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "module" TEXT NOT NULL DEFAULT 'ACADEMIC',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IeltsTest_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IeltsSection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "testId" TEXT NOT NULL,
    "skill" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "durationSec" INTEGER NOT NULL,
    "audioFileId" TEXT,
    "instructions" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "IeltsSection_testId_fkey" FOREIGN KEY ("testId") REFERENCES "IeltsTest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IeltsSection_audioFileId_fkey" FOREIGN KEY ("audioFileId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IeltsAssignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classroomId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "openAt" DATETIME,
    "dueAt" DATETIME,
    "allowExam" BOOLEAN NOT NULL DEFAULT true,
    "allowPractice" BOOLEAN NOT NULL DEFAULT true,
    "showAnswerKey" BOOLEAN NOT NULL DEFAULT true,
    "maxAttempts" INTEGER NOT NULL DEFAULT 2,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IeltsAssignment_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IeltsAssignment_testId_fkey" FOREIGN KEY ("testId") REFERENCES "IeltsTest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IeltsAttempt" (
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

-- CreateTable
CREATE TABLE "IeltsResponse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "skill" TEXT NOT NULL,
    "responseText" TEXT,
    "selectedOptionsJson" TEXT,
    "fileAssetId" TEXT,
    "wordCount" INTEGER,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "autoIsCorrect" BOOLEAN,
    "autoScore" REAL,
    "overrideScore" REAL,
    "overrideNote" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IeltsResponse_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "IeltsAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IeltsResponse_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IeltsResponse_fileAssetId_fkey" FOREIGN KEY ("fileAssetId") REFERENCES "FileAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Annotation" (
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Annotation_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Annotation_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ExerciseSubmission" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Annotation_ieltsAttemptId_fkey" FOREIGN KEY ("ieltsAttemptId") REFERENCES "IeltsAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GradeRevision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "submissionId" TEXT,
    "ieltsAttemptId" TEXT,
    "graderId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GradeRevision_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ExerciseSubmission" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GradeRevision_ieltsAttemptId_fkey" FOREIGN KEY ("ieltsAttemptId") REFERENCES "IeltsAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GradeRevision_graderId_fkey" FOREIGN KEY ("graderId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_isActive_idx" ON "User"("role", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "FileAsset_storageKey_key" ON "FileAsset"("storageKey");

-- CreateIndex
CREATE INDEX "FileAsset_uploaderId_idx" ON "FileAsset"("uploaderId");

-- CreateIndex
CREATE INDEX "FileAsset_category_idx" ON "FileAsset"("category");

-- CreateIndex
CREATE UNIQUE INDEX "Classroom_joinCode_key" ON "Classroom"("joinCode");

-- CreateIndex
CREATE INDEX "Classroom_teacherId_isArchived_idx" ON "Classroom"("teacherId", "isArchived");

-- CreateIndex
CREATE INDEX "ClassroomMember_studentId_idx" ON "ClassroomMember"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassroomMember_classroomId_studentId_key" ON "ClassroomMember"("classroomId", "studentId");

-- CreateIndex
CREATE INDEX "Announcement_classroomId_createdAt_idx" ON "Announcement"("classroomId", "createdAt");

-- CreateIndex
CREATE INDEX "Exercise_authorId_status_idx" ON "Exercise"("authorId", "status");

-- CreateIndex
CREATE INDEX "Exercise_skill_idx" ON "Exercise"("skill");

-- CreateIndex
CREATE INDEX "QuestionGroup_exerciseId_orderIndex_idx" ON "QuestionGroup"("exerciseId", "orderIndex");

-- CreateIndex
CREATE INDEX "QuestionGroup_ieltsSectionId_orderIndex_idx" ON "QuestionGroup"("ieltsSectionId", "orderIndex");

-- CreateIndex
CREATE INDEX "Question_groupId_orderIndex_idx" ON "Question"("groupId", "orderIndex");

-- CreateIndex
CREATE INDEX "Assignment_classroomId_dueAt_idx" ON "Assignment"("classroomId", "dueAt");

-- CreateIndex
CREATE INDEX "Assignment_exerciseId_idx" ON "Assignment"("exerciseId");

-- CreateIndex
CREATE INDEX "ExerciseSubmission_studentId_status_idx" ON "ExerciseSubmission"("studentId", "status");

-- CreateIndex
CREATE INDEX "ExerciseSubmission_status_submittedAt_idx" ON "ExerciseSubmission"("status", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExerciseSubmission_assignmentId_studentId_attemptNumber_key" ON "ExerciseSubmission"("assignmentId", "studentId", "attemptNumber");

-- CreateIndex
CREATE INDEX "SubmissionAnswer_questionId_idx" ON "SubmissionAnswer"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionAnswer_submissionId_questionId_key" ON "SubmissionAnswer"("submissionId", "questionId");

-- CreateIndex
CREATE INDEX "IeltsTest_authorId_status_idx" ON "IeltsTest"("authorId", "status");

-- CreateIndex
CREATE INDEX "IeltsTest_module_status_idx" ON "IeltsTest"("module", "status");

-- CreateIndex
CREATE INDEX "IeltsSection_testId_orderIndex_idx" ON "IeltsSection"("testId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "IeltsSection_testId_skill_key" ON "IeltsSection"("testId", "skill");

-- CreateIndex
CREATE INDEX "IeltsAssignment_classroomId_dueAt_idx" ON "IeltsAssignment"("classroomId", "dueAt");

-- CreateIndex
CREATE INDEX "IeltsAssignment_testId_idx" ON "IeltsAssignment"("testId");

-- CreateIndex
CREATE INDEX "IeltsAttempt_studentId_status_idx" ON "IeltsAttempt"("studentId", "status");

-- CreateIndex
CREATE INDEX "IeltsAttempt_testId_status_idx" ON "IeltsAttempt"("testId", "status");

-- CreateIndex
CREATE INDEX "IeltsAttempt_status_submittedAt_idx" ON "IeltsAttempt"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "IeltsResponse_attemptId_skill_idx" ON "IeltsResponse"("attemptId", "skill");

-- CreateIndex
CREATE INDEX "IeltsResponse_questionId_idx" ON "IeltsResponse"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "IeltsResponse_attemptId_questionId_key" ON "IeltsResponse"("attemptId", "questionId");

-- CreateIndex
CREATE INDEX "Annotation_submissionId_targetKey_idx" ON "Annotation"("submissionId", "targetKey");

-- CreateIndex
CREATE INDEX "Annotation_ieltsAttemptId_targetKey_idx" ON "Annotation"("ieltsAttemptId", "targetKey");

-- CreateIndex
CREATE INDEX "GradeRevision_submissionId_createdAt_idx" ON "GradeRevision"("submissionId", "createdAt");

-- CreateIndex
CREATE INDEX "GradeRevision_ieltsAttemptId_createdAt_idx" ON "GradeRevision"("ieltsAttemptId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");

-- CreateTable
CREATE TABLE "VocabDeck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "classroomId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "levelLabel" TEXT NOT NULL DEFAULT 'Band 6.5–7.5',
    "topicTag" TEXT NOT NULL DEFAULT 'Academic',
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "newCardsPerDay" INTEGER NOT NULL DEFAULT 15,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VocabDeck_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabDeck_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VocabCard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deckId" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "partOfSpeech" TEXT,
    "ipa" TEXT,
    "definition" TEXT NOT NULL,
    "exampleSentence" TEXT,
    "collocationsJson" TEXT,
    "synonymsJson" TEXT,
    "sourceAttemptId" TEXT,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VocabCard_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "VocabDeck" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VocabProgress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "stability" REAL NOT NULL DEFAULT 0,
    "stabilityFast" REAL NOT NULL DEFAULT 0,
    "difficulty" REAL NOT NULL DEFAULT 0,
    "state" INTEGER NOT NULL DEFAULT 0,
    "scheduleStatus" TEXT NOT NULL DEFAULT 'new',
    "scheduledDays" REAL NOT NULL DEFAULT 0,
    "learningStep" INTEGER NOT NULL DEFAULT 0,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "dueAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReviewAt" DATETIME,
    "isMastered" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "VocabProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabProgress_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "VocabCard" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VocabReviewLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "deckId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "responseMs" INTEGER,
    "scheduledDays" REAL NOT NULL,
    "reviewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VocabReviewLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabReviewLog_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "VocabCard" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabReviewLog_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "VocabDeck" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VocabBestScore" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "deckId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "bestMs" INTEGER,
    "bestAccuracy" REAL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VocabBestScore_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabBestScore_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "VocabDeck" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "VocabDeck_authorId_visibility_idx" ON "VocabDeck"("authorId", "visibility");

-- CreateIndex
CREATE INDEX "VocabDeck_classroomId_idx" ON "VocabDeck"("classroomId");

-- CreateIndex
CREATE INDEX "VocabCard_deckId_orderIndex_idx" ON "VocabCard"("deckId", "orderIndex");

-- CreateIndex
CREATE INDEX "VocabProgress_userId_dueAt_idx" ON "VocabProgress"("userId", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "VocabProgress_userId_cardId_key" ON "VocabProgress"("userId", "cardId");

-- CreateIndex
CREATE INDEX "VocabReviewLog_userId_reviewedAt_idx" ON "VocabReviewLog"("userId", "reviewedAt");

-- CreateIndex
CREATE INDEX "VocabReviewLog_deckId_reviewedAt_idx" ON "VocabReviewLog"("deckId", "reviewedAt");

-- CreateIndex
CREATE UNIQUE INDEX "VocabBestScore_userId_deckId_mode_key" ON "VocabBestScore"("userId", "deckId", "mode");

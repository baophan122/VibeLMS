-- CreateTable
CREATE TABLE "LearningMaterial" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "topicTag" TEXT NOT NULL DEFAULT 'General',
    "kind" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'ALL',
    "classroomId" TEXT,
    "uploaderId" TEXT NOT NULL,
    "fileAssetId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LearningMaterial_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LearningMaterial_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "LearningMaterial_fileAssetId_fkey" FOREIGN KEY ("fileAssetId") REFERENCES "FileAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "LearningMaterial_fileAssetId_key" ON "LearningMaterial"("fileAssetId");

-- CreateIndex
CREATE INDEX "LearningMaterial_classroomId_createdAt_idx" ON "LearningMaterial"("classroomId", "createdAt");

-- CreateIndex
CREATE INDEX "LearningMaterial_visibility_createdAt_idx" ON "LearningMaterial"("visibility", "createdAt");

-- CreateIndex
CREATE INDEX "LearningMaterial_kind_idx" ON "LearningMaterial"("kind");

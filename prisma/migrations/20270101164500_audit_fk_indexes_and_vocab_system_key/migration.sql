-- AlterTable
ALTER TABLE "VocabDeck" ADD COLUMN "systemKey" TEXT;

-- CreateIndex
CREATE INDEX "Annotation_authorId_idx" ON "Annotation"("authorId");

-- CreateIndex
CREATE INDEX "Annotation_replyAudioFileId_idx" ON "Annotation"("replyAudioFileId");

-- CreateIndex
CREATE INDEX "Announcement_authorId_idx" ON "Announcement"("authorId");

-- CreateIndex
CREATE INDEX "AnnouncementComment_authorId_idx" ON "AnnouncementComment"("authorId");

-- CreateIndex
CREATE INDEX "ClassroomRequest_fromClassroomId_idx" ON "ClassroomRequest"("fromClassroomId");

-- CreateIndex
CREATE INDEX "Exercise_audienceClassroomId_idx" ON "Exercise"("audienceClassroomId");

-- CreateIndex
CREATE INDEX "Exercise_worksheetFileId_idx" ON "Exercise"("worksheetFileId");

-- CreateIndex
CREATE INDEX "ExerciseSubmission_gradedById_idx" ON "ExerciseSubmission"("gradedById");

-- CreateIndex
CREATE INDEX "ExerciseSubmission_attachedFileId_idx" ON "ExerciseSubmission"("attachedFileId");

-- CreateIndex
CREATE INDEX "ExerciseSubmission_correctedFileId_idx" ON "ExerciseSubmission"("correctedFileId");

-- CreateIndex
CREATE INDEX "GradeRevision_graderId_idx" ON "GradeRevision"("graderId");

-- CreateIndex
CREATE INDEX "IeltsAttempt_gradedById_idx" ON "IeltsAttempt"("gradedById");

-- CreateIndex
CREATE INDEX "IeltsAttempt_correctedFileId_idx" ON "IeltsAttempt"("correctedFileId");

-- CreateIndex
CREATE INDEX "IeltsResponse_fileAssetId_idx" ON "IeltsResponse"("fileAssetId");

-- CreateIndex
CREATE INDEX "IeltsSection_audioFileId_idx" ON "IeltsSection"("audioFileId");

-- CreateIndex
CREATE INDEX "IeltsTest_audienceClassroomId_idx" ON "IeltsTest"("audienceClassroomId");

-- CreateIndex
CREATE INDEX "LearningMaterial_uploaderId_idx" ON "LearningMaterial"("uploaderId");

-- CreateIndex
CREATE INDEX "QuestionGroup_mediaFileId_idx" ON "QuestionGroup"("mediaFileId");

-- CreateIndex
CREATE INDEX "QuestionGroup_audioFileId_idx" ON "QuestionGroup"("audioFileId");

-- CreateIndex
CREATE INDEX "SubmissionAnswer_fileAssetId_idx" ON "SubmissionAnswer"("fileAssetId");

-- CreateIndex
CREATE INDEX "VocabBestScore_deckId_idx" ON "VocabBestScore"("deckId");

-- CreateIndex
CREATE UNIQUE INDEX "VocabDeck_authorId_systemKey_key" ON "VocabDeck"("authorId", "systemKey");

-- CreateIndex
CREATE INDEX "VocabProgress_cardId_idx" ON "VocabProgress"("cardId");

-- CreateIndex
CREATE INDEX "VocabReviewLog_cardId_idx" ON "VocabReviewLog"("cardId");

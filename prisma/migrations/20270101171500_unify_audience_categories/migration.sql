-- Migrate legacy 1-on-1 / GENERAL_STUDENTS audience values to COMMUNICATION_STUDENTS
UPDATE "LearningMaterial"
SET "visibility" = 'COMMUNICATION_STUDENTS'
WHERE "visibility" = 'GENERAL_STUDENTS';

UPDATE "VocabDeck"
SET "visibility" = 'COMMUNICATION_STUDENTS'
WHERE "visibility" = 'GENERAL_STUDENTS';

UPDATE "Exercise"
SET "audienceScope" = 'COMMUNICATION_STUDENTS'
WHERE "audienceScope" = 'GENERAL_STUDENTS';

UPDATE "IeltsTest"
SET "audienceScope" = 'COMMUNICATION_STUDENTS'
WHERE "audienceScope" = 'GENERAL_STUDENTS';

UPDATE "Assignment"
SET "targetScope" = 'COMMUNICATION_STUDENTS'
WHERE "targetScope" = 'GENERAL_STUDENTS';

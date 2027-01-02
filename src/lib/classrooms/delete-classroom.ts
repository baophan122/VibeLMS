import { prisma } from "@/lib/db";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";

export type ClassroomDeleteResourcePolicy = "keep_private" | "delete";

/**
 * Deletes a classroom with an explicit resource policy for classroom-scoped
 * materials, vocab decks, exercises, and IELTS tests:
 * - `"keep_private"` (default): converts classroom-scoped resources to PRIVATE and detaches them
 *   before deleting the classroom.
 * - `"delete"`: permanently deletes classroom-scoped resources and reclaims their FileAssets.
 * In both modes, cascading classroom assignment submissions and orphaned FileAssets are cleaned up.
 */
export async function deleteClassroomWithCleanup(
  classroomId: string,
  options?: { resourcePolicy?: ClassroomDeleteResourcePolicy },
): Promise<void> {
  const resourcePolicy: ClassroomDeleteResourcePolicy =
    options?.resourcePolicy ?? "keep_private";

  const orphanCandidates = await prisma.$transaction(async (tx) => {
    const candidates: Array<string | null | undefined> = [];

    const submissions = await tx.exerciseSubmission.findMany({
      where: { assignment: { classroomId } },
      select: {
        attachedFileId: true,
        correctedFileId: true,
        answers: { select: { fileAssetId: true } },
        annotations: { select: { replyAudioFileId: true } },
      },
    });
    for (const s of submissions) {
      candidates.push(s.attachedFileId, s.correctedFileId);
      for (const a of s.answers) candidates.push(a.fileAssetId);
      for (const ann of s.annotations) candidates.push(ann.replyAudioFileId);
    }

    if (resourcePolicy === "delete") {
      const [materials, exercises, ieltsTests] = await Promise.all([
        tx.learningMaterial.findMany({
          where: { classroomId },
          select: { fileAssetId: true },
        }),
        tx.exercise.findMany({
          where: { audienceClassroomId: classroomId },
          select: {
            worksheetFileId: true,
            groups: {
              select: {
                mediaFileId: true,
                audioFileId: true,
              },
            },
            assignments: {
              select: {
                submissions: {
                  select: {
                    attachedFileId: true,
                    correctedFileId: true,
                    answers: { select: { fileAssetId: true } },
                    annotations: { select: { replyAudioFileId: true } },
                  },
                },
              },
            },
          },
        }),
        tx.ieltsTest.findMany({
          where: { audienceClassroomId: classroomId },
          select: {
            sections: {
              select: {
                audioFileId: true,
                groups: {
                  select: {
                    mediaFileId: true,
                    audioFileId: true,
                  },
                },
              },
            },
            attempts: {
              select: {
                correctedFileId: true,
                responses: { select: { fileAssetId: true } },
                annotations: { select: { replyAudioFileId: true } },
              },
            },
          },
        }),
      ]);

      for (const m of materials) {
        candidates.push(m.fileAssetId);
      }
      for (const ex of exercises) {
        candidates.push(ex.worksheetFileId);
        for (const grp of ex.groups) {
          candidates.push(grp.mediaFileId, grp.audioFileId);
        }
        for (const assign of ex.assignments) {
          for (const sub of assign.submissions) {
            candidates.push(sub.attachedFileId, sub.correctedFileId);
            for (const ans of sub.answers) candidates.push(ans.fileAssetId);
            for (const ann of sub.annotations) candidates.push(ann.replyAudioFileId);
          }
        }
      }
      for (const test of ieltsTests) {
        for (const sec of test.sections) {
          candidates.push(sec.audioFileId);
          for (const grp of sec.groups) {
            candidates.push(grp.mediaFileId, grp.audioFileId);
          }
        }
        for (const att of test.attempts) {
          candidates.push(att.correctedFileId);
          for (const resp of att.responses) candidates.push(resp.fileAssetId);
          for (const ann of att.annotations) candidates.push(ann.replyAudioFileId);
        }
      }

      await tx.learningMaterial.deleteMany({ where: { classroomId } });
      await tx.vocabDeck.deleteMany({ where: { classroomId } });
      await tx.exercise.deleteMany({ where: { audienceClassroomId: classroomId } });
      await tx.ieltsTest.deleteMany({ where: { audienceClassroomId: classroomId } });
    } else {
      await tx.learningMaterial.updateMany({
        where: { classroomId },
        data: { visibility: "PRIVATE", classroomId: null },
      });
      await tx.vocabDeck.updateMany({
        where: { classroomId },
        data: { visibility: "PRIVATE", classroomId: null },
      });
      await tx.exercise.updateMany({
        where: { audienceClassroomId: classroomId },
        data: { audienceScope: "PRIVATE", audienceClassroomId: null },
      });
      await tx.ieltsTest.updateMany({
        where: { audienceClassroomId: classroomId },
        data: { audienceScope: "PRIVATE", audienceClassroomId: null },
      });
    }

    await tx.classroom.delete({ where: { id: classroomId } });
    return candidates;
  });

  invalidateFileReadGrantCache();
  await cleanupOrphanedFileAssets(orphanCandidates);
}

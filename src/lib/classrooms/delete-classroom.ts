import { prisma } from "@/lib/db";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";

/**
 * Deletes a classroom and reclaims any FileAssets orphaned by cascading deletion
 * of classroom submissions, answers, annotations, and learning materials.
 */
export async function deleteClassroomWithCleanup(classroomId: string): Promise<void> {
  const [submissions, materials] = await Promise.all([
    prisma.exerciseSubmission.findMany({
      where: { assignment: { classroomId } },
      select: {
        attachedFileId: true,
        correctedFileId: true,
        answers: { select: { fileAssetId: true } },
        annotations: { select: { replyAudioFileId: true } },
      },
    }),
    prisma.learningMaterial.findMany({
      where: { classroomId },
      select: { fileAssetId: true },
    }),
  ]);

  const orphanCandidates: Array<string | null | undefined> = [
    ...materials.map((m) => m.fileAssetId),
    ...submissions.flatMap((s) => [
      s.attachedFileId,
      s.correctedFileId,
      ...s.answers.map((a) => a.fileAssetId),
      ...s.annotations.map((a) => a.replyAudioFileId),
    ]),
  ];

  await prisma.classroom.delete({ where: { id: classroomId } });
  invalidateFileReadGrantCache();
  await cleanupOrphanedFileAssets(orphanCandidates);
}

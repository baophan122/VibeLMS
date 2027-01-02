import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { ExerciseInputSchema } from "@/lib/schemas";
import { resolveAudienceTarget } from "@/lib/auth/audience";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { assertOwnedFileAttachments } from "@/lib/storage/ownership";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";

export async function GET(
  _request: Request,
  context: { params: Promise<{ exerciseId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { exerciseId } = await context.params;
    const exercise = await prisma.exercise.findUnique({
      where: { id: exerciseId },
      include: {
        worksheetFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
        groups: {
          orderBy: { orderIndex: "asc" },
          include: {
            mediaFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
            questions: { orderBy: { orderIndex: "asc" } },
          },
        },
      },
    });
    if (!exercise) throw new AuthError(404, "Exercise not found");
    if (user.role !== "ADMIN" && exercise.authorId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }

    return NextResponse.json({
      exercise: {
        ...exercise,
        groups: exercise.groups.map((g) => ({
          ...g,
          promptMeta: safeJsonParse(g.promptMetaJson, null),
          questions: g.questions.map((q) => ({
            ...q,
            options: safeJsonParse(q.optionsJson, []),
            acceptedAnswers: safeJsonParse(q.acceptedAnswersJson, []),
          })),
        })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ exerciseId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { exerciseId } = await context.params;
    const existing = await prisma.exercise.findUnique({
      where: { id: exerciseId },
      select: {
        id: true,
        authorId: true,
        worksheetFileId: true,
        groups: { select: { mediaFileId: true } },
      },
    });
    if (!existing) throw new AuthError(404, "Exercise not found");
    if (user.role !== "ADMIN" && existing.authorId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }

    const body = await readJsonBody(request);
    const parsed = ExerciseInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid exercise payload" },
        { status: 400 },
      );
    }
    const d = parsed.data;
    const audience = await resolveAudienceTarget(user, {
      audienceScope: d.audienceScope,
      classroomId: d.audienceClassroomId,
      studentId: d.audienceStudentId,
    });
    await assertOwnedFileAttachments(
      user,
      [d.worksheetFileId, ...d.groups.map((g) => g.mediaFileId)],
      [
        ...(existing.worksheetFileId ? [existing.worksheetFileId] : []),
        ...existing.groups.map((g) => g.mediaFileId).filter((id): id is string => Boolean(id)),
      ],
      { allowAccessibleMaterials: true },
    );

    const updated = await prisma.$transaction(async (tx) => {
      const existingGroups = await tx.questionGroup.findMany({
        where: { exerciseId },
        include: { questions: true },
      });
      const existingGroupIds = new Set(existingGroups.map((g) => g.id));
      const existingQuestionIds = new Set<string>();
      const existingQuestionMap = new Map<string, { type: string }>();
      for (const g of existingGroups) {
        for (const q of g.questions) {
          existingQuestionIds.add(q.id);
          existingQuestionMap.set(q.id, { type: q.type });
        }
      }

      const keptGroupIds = new Set<string>();
      const keptQuestionIds = new Set<string>();
      const typeChangedQuestionIds: string[] = [];
      for (const g of d.groups) {
        if (g.id && existingGroupIds.has(g.id)) keptGroupIds.add(g.id);
        for (const q of g.questions) {
          if (q.id && existingQuestionIds.has(q.id)) {
            keptQuestionIds.add(q.id);
            const prev = existingQuestionMap.get(q.id);
            if (prev && prev.type !== q.type) {
              typeChangedQuestionIds.push(q.id);
            }
          }
        }
      }

      if (typeChangedQuestionIds.length > 0) {
        const linkedTypeChanges = await tx.submissionAnswer.count({
          where: { questionId: { in: typeChangedQuestionIds } },
        });
        if (linkedTypeChanges > 0) {
          throw new AuthError(
            409,
            "Cannot change the question type of questions that already have student submissions.",
          );
        }
      }

      const removedQuestionIds = [...existingQuestionIds].filter((id) => !keptQuestionIds.has(id));
      if (removedQuestionIds.length > 0) {
        const linkedAnswers = await tx.submissionAnswer.count({
          where: { questionId: { in: removedQuestionIds } },
        });
        if (linkedAnswers > 0) {
          throw new AuthError(
            409,
            "Cannot remove questions that already have student submissions. Edit them in place or duplicate the exercise.",
          );
        }
        await tx.question.deleteMany({ where: { id: { in: removedQuestionIds } } });
      }

      const ex = await tx.exercise.update({
        where: { id: exerciseId },
        data: {
          title: d.title,
          description: d.description,
          skill: d.skill,
          kind: d.kind,
          level: d.level,
          instructions: d.instructions,
          status: d.status,
          audienceScope: audience.audienceScope,
          audienceClassroomId: audience.classroomId,
          audienceStudentId: audience.studentId,
          isGraded: d.isGraded,
          isWorksheet: d.isWorksheet,
          worksheetFileId: d.isWorksheet ? (d.worksheetFileId ?? null) : null,
        },
      });

      for (let gi = 0; gi < d.groups.length; gi++) {
        const g = d.groups[gi];
        const grpData = {
          exerciseId: ex.id,
          orderIndex: gi,
          title: g.title,
          instructions: g.instructions,
          passageText: g.passageText ?? null,
          mediaFileId: g.mediaFileId ?? null,
          promptMetaJson: g.promptMeta ? JSON.stringify(g.promptMeta) : null,
        };
        const group =
          g.id && existingGroupIds.has(g.id)
            ? await tx.questionGroup.update({ where: { id: g.id }, data: grpData })
            : await tx.questionGroup.create({ data: grpData });

        const toCreate: Array<{
          groupId: string;
          orderIndex: number;
          questionNumber: number;
          type: string;
          prompt: string;
          optionsJson: string | null;
          acceptedAnswersJson: string | null;
          maxWords: number | null;
          points: number;
          explanation: string | null;
        }> = [];

        for (let qi = 0; qi < g.questions.length; qi++) {
          const q = g.questions[qi];
          const qData = {
            groupId: group.id,
            orderIndex: qi,
            questionNumber: q.questionNumber ?? qi + 1,
            type: q.type,
            prompt: q.prompt,
            optionsJson: q.options.length > 0 ? JSON.stringify(q.options) : null,
            acceptedAnswersJson:
              q.acceptedAnswers.length > 0 ? JSON.stringify(q.acceptedAnswers) : null,
            maxWords: q.maxWords ?? null,
            points: q.points,
            explanation: q.explanation ?? null,
          };
          if (q.id && existingQuestionIds.has(q.id)) {
            await tx.question.update({ where: { id: q.id }, data: qData });
          } else {
            toCreate.push(qData);
          }
        }
        if (toCreate.length > 0) {
          await tx.question.createMany({ data: toCreate });
        }
      }

      // Delete removed groups AFTER kept questions have been moved to their updated groups
      const removedGroupIds = [...existingGroupIds].filter((id) => !keptGroupIds.has(id));
      if (removedGroupIds.length > 0) {
        await tx.questionGroup.deleteMany({ where: { id: { in: removedGroupIds } } });
      }
      return ex;
    });

    const newFileIds = new Set(
      [
        d.isWorksheet ? d.worksheetFileId : null,
        ...d.groups.map((g) => g.mediaFileId),
      ].filter((id): id is string => Boolean(id)),
    );
    const removedFileIds = [
      existing.worksheetFileId,
      ...existing.groups.map((g) => g.mediaFileId),
    ].filter((id): id is string => typeof id === "string" && id.length > 0 && !newFileIds.has(id));
    if (removedFileIds.length > 0) {
      await cleanupOrphanedFileAssets(removedFileIds);
    }
    invalidateFileReadGrantCache();

    return NextResponse.json({ exercise: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ exerciseId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { exerciseId } = await context.params;
    const existing = await prisma.exercise.findUnique({
      where: { id: exerciseId },
      select: {
        id: true,
        authorId: true,
        worksheetFileId: true,
        groups: { select: { mediaFileId: true, audioFileId: true } },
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
    });
    if (!existing) throw new AuthError(404, "Exercise not found");
    if (user.role !== "ADMIN" && existing.authorId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }
    const orphanCandidates = Array.from(
      new Set(
        [
          existing.worksheetFileId,
          ...existing.groups.flatMap((g) => [g.mediaFileId, g.audioFileId]),
          ...existing.assignments.flatMap((asgn) =>
            asgn.submissions.flatMap((s) => [
              s.attachedFileId,
              s.correctedFileId,
              ...s.answers.map((a) => a.fileAssetId),
              ...s.annotations.map((ann) => ann.replyAudioFileId),
            ]),
          ),
        ].filter((id): id is string => Boolean(id)),
      ),
    );
    await prisma.exercise.delete({ where: { id: exerciseId } });
    invalidateFileReadGrantCache();
    if (orphanCandidates.length > 0) {
      await cleanupOrphanedFileAssets(orphanCandidates);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

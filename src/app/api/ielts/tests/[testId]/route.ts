import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { canStudentAccessIeltsTestByAudience, resolveAudienceTarget } from "@/lib/auth/audience";
import { IeltsTestInputSchema } from "@/lib/schemas";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";
import { assertOwnedFileAttachments } from "@/lib/storage/ownership";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";

export async function GET(
  _request: Request,
  context: { params: Promise<{ testId: string }> },
) {
  try {
    const user = await requireUserApi();
    if (!(await userHasIeltsAccess(user))) {
      throw new AuthError(403, "IELTS Practice is available only to students enrolled in an IELTS class.");
    }
    const { testId } = await context.params;
    const isStaff = user.role === "ADMIN" || user.role === "TEACHER";

    const test = await prisma.ieltsTest.findUnique({
      where: { id: testId },
      include: {
        audienceClassroom: { select: { teacherId: true, isArchived: true } },
        sections: {
          orderBy: { orderIndex: "asc" },
          include: {
            audioFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, durationSec: true } },
            groups: {
              orderBy: { orderIndex: "asc" },
              include: {
                mediaFile: { select: { id: true, originalName: true, mimeType: true } },
                audioFile: {
                  select: { id: true, originalName: true, mimeType: true, sizeBytes: true, durationSec: true },
                },
                questions: { orderBy: { orderIndex: "asc" } },
              },
            },
          },
        },
      },
    });
    if (!test) throw new AuthError(404, "IELTS test not found");
    if (!isStaff && test.status !== "PUBLISHED") throw new AuthError(403, "Test is not published");
    if (!isStaff) {
      const [studentCtx, explicitAssign] = await Promise.all([
        getStudentCategoryContext(user.id),
        prisma.ieltsAssignment.findFirst({
          where: {
            testId: test.id,
            classroom: { isArchived: false, members: { some: { studentId: user.id } } },
          },
          select: { id: true },
        }),
      ]);
      if (!canStudentAccessIeltsTestByAudience(user, test, studentCtx, Boolean(explicitAssign))) {
        throw new AuthError(403, "You do not have access to this mock test");
      }
    }
    if (
      user.role === "TEACHER" &&
      test.authorId !== user.id &&
      !(test.status === "PUBLISHED" && test.isTemplate) &&
      !(
        test.status === "PUBLISHED" &&
        test.audienceScope === "CLASSROOM" &&
        test.audienceClassroom?.teacherId === user.id &&
        !test.audienceClassroom?.isArchived
      )
    ) {
      throw new AuthError(403, "Forbidden");
    }

    return NextResponse.json({
      test: {
        ...test,
        sections: test.sections.map((s) => ({
          ...s,
          transcript: isStaff ? s.transcript : null,
          groups: s.groups.map((g) => ({
            ...g,
            passageText: g.passageText,
            promptMeta: safeJsonParse(g.promptMetaJson, null),
            questions: g.questions.map((q) => sanitizeQuestionForStudent(q, isStaff)),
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
  context: { params: Promise<{ testId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { testId } = await context.params;
    const existing = await prisma.ieltsTest.findUnique({
      where: { id: testId },
      select: {
        id: true,
        authorId: true,
        sections: {
          select: {
            audioFileId: true,
            groups: { select: { mediaFileId: true, audioFileId: true } },
          },
        },
      },
    });
    if (!existing) throw new AuthError(404, "IELTS test not found");
    if (user.role !== "ADMIN" && existing.authorId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }

    const body = await request.json();
    const parsed = IeltsTestInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
    }
    const d = parsed.data;
    const audience = await resolveAudienceTarget(user, {
      audienceScope: d.audienceScope,
      classroomId: d.audienceClassroomId,
      studentId: d.audienceStudentId,
    });
    await assertOwnedFileAttachments(
      user,
      d.sections.flatMap((s) => [
        s.audioFileId,
        ...s.groups.flatMap((g) => [g.mediaFileId, g.audioFileId]),
      ]),
      existing.sections.flatMap((s) => [
        ...(s.audioFileId ? [s.audioFileId] : []),
        ...s.groups
          .flatMap((g) => [g.mediaFileId, g.audioFileId])
          .filter((id): id is string => Boolean(id)),
      ]),
    );

    const updated = await prisma.$transaction(async (tx) => {
      const existingSections = await tx.ieltsSection.findMany({
        where: { testId },
        include: { groups: { include: { questions: true } } },
      });

      const sectionById = new Map(existingSections.map((s) => [s.id, s]));
      const sectionBySkill = new Map(existingSections.map((s) => [s.skill, s]));
      const existingGroupIds = new Set<string>();
      const existingQuestionIds = new Set<string>();
      const existingQuestionMap = new Map<string, { type: string }>();
      for (const s of existingSections) {
        for (const g of s.groups) {
          existingGroupIds.add(g.id);
          for (const q of g.questions) {
            existingQuestionIds.add(q.id);
            existingQuestionMap.set(q.id, { type: q.type });
          }
        }
      }

      const incomingSkills = new Set(d.sections.map((s) => s.skill));
      if (incomingSkills.size !== d.sections.length) {
        throw new AuthError(400, "Duplicate IELTS skill section in request");
      }

      const keptSectionIds = new Set<string>();
      const keptGroupIds = new Set<string>();
      const keptQuestionIds = new Set<string>();
      const typeChangedQuestionIds: string[] = [];

      for (const s of d.sections) {
        const matchedSec = (s.id ? sectionById.get(s.id) : undefined) ?? sectionBySkill.get(s.skill);
        if (matchedSec) keptSectionIds.add(matchedSec.id);
        for (const g of s.groups) {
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
      }

      if (typeChangedQuestionIds.length > 0) {
        const linkedTypeChanges = await tx.ieltsResponse.count({
          where: { questionId: { in: typeChangedQuestionIds } },
        });
        if (linkedTypeChanges > 0) {
          throw new AuthError(
            409,
            "Cannot change the question type of questions that already have student responses.",
          );
        }
      }

      const removedQuestionIds = [...existingQuestionIds].filter((id) => !keptQuestionIds.has(id));
      if (removedQuestionIds.length > 0) {
        const linkedResponses = await tx.ieltsResponse.count({
          where: { questionId: { in: removedQuestionIds } },
        });
        if (linkedResponses > 0) {
          throw new AuthError(
            409,
            "Cannot remove questions that already have student responses. Edit them in place or create a new test version.",
          );
        }
      }

      const removedSectionIds = existingSections
        .map((s) => s.id)
        .filter((id) => !keptSectionIds.has(id));
      const removedGroupIds = [...existingGroupIds].filter((id) => !keptGroupIds.has(id));

      if (removedQuestionIds.length > 0) {
        await tx.question.deleteMany({ where: { id: { in: removedQuestionIds } } });
      }

      const t = await tx.ieltsTest.update({
        where: { id: testId },
        data: {
          title: d.title,
          description: d.description,
          module: d.module,
          status: d.status,
          audienceScope: audience.audienceScope,
          audienceClassroomId: audience.classroomId,
          audienceStudentId: audience.studentId,
        },
      });

      for (let si = 0; si < d.sections.length; si++) {
        const s = d.sections[si];
        const matchedSec = (s.id ? sectionById.get(s.id) : undefined) ?? sectionBySkill.get(s.skill);
        const normalizedAudioMode =
          s.skill === "LISTENING" && s.audioMode === "PER_SECTION" ? "PER_SECTION" : "SINGLE";
        const secData = {
          skill: s.skill,
          orderIndex: si,
          durationSec: s.durationSec,
          audioMode: normalizedAudioMode,
          audioFileId: normalizedAudioMode === "PER_SECTION" ? null : (s.audioFileId ?? null),
          instructions: s.instructions,
          transcript: s.transcript ?? null,
        };
        const sec = matchedSec
          ? await tx.ieltsSection.update({ where: { id: matchedSec.id }, data: secData })
          : await tx.ieltsSection.create({ data: { testId: t.id, ...secData } });

        for (let gi = 0; gi < s.groups.length; gi++) {
          const g = s.groups[gi];
          const grpData = {
            ieltsSectionId: sec.id,
            orderIndex: gi,
            title: g.title,
            instructions: g.instructions,
            passageText: g.passageText ?? null,
            mediaFileId: g.mediaFileId ?? null,
            audioFileId:
              s.skill === "LISTENING" && normalizedAudioMode === "PER_SECTION"
                ? (g.audioFileId ?? null)
                : null,
            promptMetaJson: g.promptMeta ? JSON.stringify(g.promptMeta) : null,
          };
          const grp =
            g.id && existingGroupIds.has(g.id)
              ? await tx.questionGroup.update({ where: { id: g.id }, data: grpData })
              : await tx.questionGroup.create({ data: grpData });

          for (let qi = 0; qi < g.questions.length; qi++) {
            const q = g.questions[qi];
            const qData = {
              groupId: grp.id,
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
              await tx.question.create({ data: qData });
            }
          }
        }
      }

      // Delete removed groups & sections AFTER moving/updating kept questions so
      // merging groups never cascade-deletes kept questions or student responses.
      if (removedGroupIds.length > 0) {
        await tx.questionGroup.deleteMany({ where: { id: { in: removedGroupIds } } });
      }
      if (removedSectionIds.length > 0) {
        await tx.ieltsSection.deleteMany({ where: { id: { in: removedSectionIds } } });
      }

      return t;
    });

    const retainedIds = new Set(
      d.sections
        .flatMap((s) => [
          s.skill === "LISTENING" && s.audioMode === "PER_SECTION" ? null : s.audioFileId,
          ...s.groups.flatMap((g) => [
            g.mediaFileId,
            s.skill === "LISTENING" && s.audioMode === "PER_SECTION" ? g.audioFileId : null,
          ]),
        ])
        .filter((id): id is string => Boolean(id)),
    );
    const removedFileIds = existing.sections
      .flatMap((s) => [s.audioFileId, ...s.groups.flatMap((g) => [g.mediaFileId, g.audioFileId])])
      .filter((id): id is string => typeof id === "string" && id.length > 0 && !retainedIds.has(id));
    if (removedFileIds.length > 0) {
      await cleanupOrphanedFileAssets(removedFileIds);
    }

    return NextResponse.json({ test: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ testId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { testId } = await context.params;
    const existing = await prisma.ieltsTest.findUnique({
      where: { id: testId },
      select: {
        id: true,
        authorId: true,
        sections: {
          select: {
            audioFileId: true,
            groups: { select: { mediaFileId: true, audioFileId: true } },
          },
        },
      },
    });
    if (!existing) throw new AuthError(404, "IELTS test not found");
    if (user.role !== "ADMIN" && existing.authorId !== user.id) {
      throw new AuthError(403, "Only the test author or an administrator can delete this mock test");
    }

    const candidateFileIds = Array.from(
      new Set(
        existing.sections
          .flatMap((s) => [
            s.audioFileId,
            ...s.groups.flatMap((g) => [g.mediaFileId, g.audioFileId]),
          ])
          .filter((id): id is string => Boolean(id)),
      ),
    );

    await prisma.ieltsTest.delete({ where: { id: testId } });

    if (candidateFileIds.length > 0) {
      await cleanupOrphanedFileAssets(candidateFileIds);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

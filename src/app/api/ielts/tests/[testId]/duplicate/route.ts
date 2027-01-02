import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { canTeacherUseIeltsTest } from "@/lib/auth/audience";
import { getServerMessages } from "@/lib/i18n/server";
import { formatDuplicateTitle } from "@/lib/i18n/auto-content";

export async function POST(
  _request: Request,
  context: { params: Promise<{ testId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { testId } = await context.params;

    const source = await prisma.ieltsTest.findUnique({
      where: { id: testId },
      include: {
        audienceClassroom: { select: { teacherId: true, isArchived: true } },
        audienceStudent: { select: { isActive: true } },
        sections: {
          orderBy: { orderIndex: "asc" },
          include: {
            groups: {
              orderBy: { orderIndex: "asc" },
              include: { questions: { orderBy: { orderIndex: "asc" } } },
            },
          },
        },
      },
    });
    if (!source) throw new AuthError(404, "IELTS test not found");
    if (!canTeacherUseIeltsTest(user, source)) {
      throw new AuthError(403, "Forbidden");
    }

    const sameAuthor = source.authorId === user.id;
    const classroomAudienceValid =
      sameAuthor &&
      source.audienceScope === "CLASSROOM" &&
      Boolean(source.audienceClassroomId && source.audienceClassroom && !source.audienceClassroom.isArchived);
    const studentAudienceValid =
      sameAuthor &&
      source.audienceScope === "DIRECT_STUDENT" &&
      Boolean(source.audienceStudentId && source.audienceStudent?.isActive);
    const clonedAudienceScope = !sameAuthor
      ? "ALL"
      : source.audienceScope === "CLASSROOM"
        ? classroomAudienceValid
          ? "CLASSROOM"
          : "ALL"
        : source.audienceScope === "DIRECT_STUDENT"
          ? studentAudienceValid
            ? "DIRECT_STUDENT"
            : "ALL"
          : source.audienceScope;

    const { locale } = await getServerMessages();
    const cloned = await prisma.$transaction(async (tx) => {
      const test = await tx.ieltsTest.create({
        data: {
          authorId: user.id,
          title: formatDuplicateTitle(source.title, locale, 160),
          description: source.description,
          module: source.module,
          status: "DRAFT",
          audienceScope: clonedAudienceScope,
          audienceClassroomId: classroomAudienceValid ? source.audienceClassroomId : null,
          audienceStudentId: studentAudienceValid ? source.audienceStudentId : null,
          isTemplate: false,
        },
      });

      for (const s of source.sections) {
        const sec = await tx.ieltsSection.create({
          data: {
            testId: test.id,
            skill: s.skill,
            orderIndex: s.orderIndex,
            durationSec: s.durationSec,
            audioMode: s.audioMode,
            audioFileId: s.audioFileId,
            instructions: s.instructions,
            transcript: s.transcript,
          },
        });
        for (const g of s.groups) {
          const grp = await tx.questionGroup.create({
            data: {
              ieltsSectionId: sec.id,
              orderIndex: g.orderIndex,
              title: g.title,
              instructions: g.instructions,
              passageText: g.passageText,
              mediaFileId: g.mediaFileId,
              audioFileId: g.audioFileId,
              promptMetaJson: g.promptMetaJson,
            },
          });
          if (g.questions.length > 0) {
            await tx.question.createMany({
              data: g.questions.map((q) => ({
                groupId: grp.id,
                orderIndex: q.orderIndex,
                questionNumber: q.questionNumber,
                type: q.type,
                prompt: q.prompt,
                optionsJson: q.optionsJson,
                acceptedAnswersJson: q.acceptedAnswersJson,
                maxWords: q.maxWords,
                points: q.points,
                explanation: q.explanation,
              })),
            });
          }
        }
      }

      return test;
    });

    return NextResponse.json({ test: cloned }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

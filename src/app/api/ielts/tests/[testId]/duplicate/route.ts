import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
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
    const isTargetedTeacher =
      source.status === "PUBLISHED" &&
      source.audienceScope === "CLASSROOM" &&
      source.audienceClassroom?.teacherId === user.id &&
      !source.audienceClassroom?.isArchived;
    if (
      user.role !== "ADMIN" &&
      source.authorId !== user.id &&
      !(source.status === "PUBLISHED" && source.isTemplate) &&
      !isTargetedTeacher
    ) {
      throw new AuthError(403, "Forbidden");
    }

    const { locale } = await getServerMessages();
    const cloned = await prisma.$transaction(async (tx) => {
      const test = await tx.ieltsTest.create({
        data: {
          authorId: user.id,
          title: formatDuplicateTitle(source.title, locale),
          description: source.description,
          module: source.module,
          status: "DRAFT",
          audienceScope: source.authorId === user.id ? source.audienceScope : "ALL",
          audienceClassroomId: source.authorId === user.id ? source.audienceClassroomId : null,
          audienceStudentId: source.authorId === user.id ? source.audienceStudentId : null,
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

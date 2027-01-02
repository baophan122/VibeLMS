import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { formatDuplicateTitle } from "@/lib/i18n/auto-content";

export async function POST(
  _request: Request,
  context: { params: Promise<{ exerciseId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { exerciseId } = await context.params;

    const source = await prisma.exercise.findUnique({
      where: { id: exerciseId },
      include: {
        groups: {
          orderBy: { orderIndex: "asc" },
          include: { questions: { orderBy: { orderIndex: "asc" } } },
        },
      },
    });
    if (!source) throw new AuthError(404, "Exercise not found");
    if (user.role !== "ADMIN" && source.authorId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }

    const { locale } = await getServerMessages();
    const cloned = await prisma.$transaction(async (tx) => {
      const ex = await tx.exercise.create({
        data: {
          authorId: user.id,
          title: formatDuplicateTitle(source.title, locale),
          description: source.description,
          skill: source.skill,
          kind: source.kind,
          level: source.level,
          instructions: source.instructions,
          status: "DRAFT",
          audienceScope: source.authorId === user.id ? source.audienceScope : "ALL",
          audienceClassroomId: source.authorId === user.id ? source.audienceClassroomId : null,
          audienceStudentId: source.authorId === user.id ? source.audienceStudentId : null,
          isGraded: source.isGraded,
          isWorksheet: source.isWorksheet,
          worksheetFileId: source.worksheetFileId,
        },
      });
      for (const g of source.groups) {
        const grp = await tx.questionGroup.create({
          data: {
            exerciseId: ex.id,
            orderIndex: g.orderIndex,
            title: g.title,
            instructions: g.instructions,
            passageText: g.passageText,
            mediaFileId: g.mediaFileId,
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
      return ex;
    });

    return NextResponse.json({ exercise: cloned }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

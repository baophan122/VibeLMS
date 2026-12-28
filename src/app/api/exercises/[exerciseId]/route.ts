import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { ExerciseInputSchema } from "@/lib/schemas";
import { safeJsonParse } from "@/lib/ielts/sanitizer";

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
      select: { id: true, authorId: true },
    });
    if (!existing) throw new AuthError(404, "Exercise not found");
    if (user.role !== "ADMIN" && existing.authorId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }

    const body = await request.json();
    const parsed = ExerciseInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid exercise payload" },
        { status: 400 },
      );
    }
    const d = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.questionGroup.deleteMany({ where: { exerciseId } });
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
          isWorksheet: d.isWorksheet,
          worksheetFileId: d.worksheetFileId ?? null,
        },
      });
      for (let gi = 0; gi < d.groups.length; gi++) {
        const g = d.groups[gi];
        const group = await tx.questionGroup.create({
          data: {
            exerciseId: ex.id,
            orderIndex: gi,
            title: g.title,
            instructions: g.instructions,
            passageText: g.passageText ?? null,
            mediaFileId: g.mediaFileId ?? null,
            promptMetaJson: g.promptMeta ? JSON.stringify(g.promptMeta) : null,
          },
        });
        for (let qi = 0; qi < g.questions.length; qi++) {
          const q = g.questions[qi];
          await tx.question.create({
            data: {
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
            },
          });
        }
      }
      return ex;
    });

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
      select: { id: true, authorId: true },
    });
    if (!existing) throw new AuthError(404, "Exercise not found");
    if (user.role !== "ADMIN" && existing.authorId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }
    await prisma.exercise.delete({ where: { id: exerciseId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

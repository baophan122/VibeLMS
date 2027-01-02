import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, readJsonBody, handleApiError } from "@/lib/auth/guards";
import { ExerciseInputSchema } from "@/lib/schemas";
import { resolveAudienceTarget } from "@/lib/auth/audience";
import { assertOwnedFileAttachments } from "@/lib/storage/ownership";

export async function GET() {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const where = user.role === "ADMIN" ? {} : { authorId: user.id };

    const exercises = await prisma.exercise.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 300,
      select: {
        id: true,
        title: true,
        description: true,
        skill: true,
        kind: true,
        level: true,
        status: true,
        audienceScope: true,
        audienceClassroomId: true,
        audienceStudentId: true,
        isWorksheet: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { groups: true, assignments: true } },
        groups: {
          select: { _count: { select: { questions: true } } },
        },
      },
    });

    return NextResponse.json({
      exercises: exercises.map((e) => ({
        ...e,
        questionCount: e.groups.reduce((sum, g) => sum + g._count.questions, 0),
        groups: undefined,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const body = await readJsonBody(request);
    const parsed = ExerciseInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid exercise payload", issues: parsed.error.issues },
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
      [],
      { allowAccessibleMaterials: true },
    );
    const exercise = await prisma.$transaction(async (tx) => {
      const created = await tx.exercise.create({
        data: {
          authorId: user.id,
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
        const group = await tx.questionGroup.create({
          data: {
            exerciseId: created.id,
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
      return created;
    });

    return NextResponse.json({ exercise }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { IeltsTestInputSchema } from "@/lib/schemas";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";

export async function GET(
  _request: Request,
  context: { params: Promise<{ testId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { testId } = await context.params;
    const isStaff = user.role === "ADMIN" || user.role === "TEACHER";

    const test = await prisma.ieltsTest.findUnique({
      where: { id: testId },
      include: {
        sections: {
          orderBy: { orderIndex: "asc" },
          include: {
            audioFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, durationSec: true } },
            groups: {
              orderBy: { orderIndex: "asc" },
              include: {
                mediaFile: { select: { id: true, originalName: true, mimeType: true } },
                questions: { orderBy: { orderIndex: "asc" } },
              },
            },
          },
        },
      },
    });
    if (!test) throw new AuthError(404, "IELTS test not found");
    if (!isStaff && test.status !== "PUBLISHED") throw new AuthError(403, "Test is not published");

    return NextResponse.json({
      test: {
        ...test,
        sections: test.sections.map((s) => ({
          ...s,
          groups: s.groups.map((g) => ({
            ...g,
            // Hide listening transcript from students before grading
            passageText: !isStaff && s.skill === "LISTENING" ? null : g.passageText,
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
      select: { id: true, authorId: true },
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

    const updated = await prisma.$transaction(async (tx) => {
      await tx.ieltsSection.deleteMany({ where: { testId } });
      const t = await tx.ieltsTest.update({
        where: { id: testId },
        data: {
          title: d.title,
          description: d.description,
          module: d.module,
          status: d.status,
        },
      });
      for (let si = 0; si < d.sections.length; si++) {
        const s = d.sections[si];
        const sec = await tx.ieltsSection.create({
          data: {
            testId: t.id,
            skill: s.skill,
            orderIndex: si,
            durationSec: s.durationSec,
            audioFileId: s.audioFileId ?? null,
            instructions: s.instructions,
            transcript: s.transcript ?? null,
          },
        });
        for (let gi = 0; gi < s.groups.length; gi++) {
          const g = s.groups[gi];
          const grp = await tx.questionGroup.create({
            data: {
              ieltsSectionId: sec.id,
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
              },
            });
          }
        }
      }
      return t;
    });

    return NextResponse.json({ test: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

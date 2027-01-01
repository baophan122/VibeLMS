import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";

export async function GET(
  _request: Request,
  context: { params: Promise<{ testId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { testId } = await context.params;

    const test = await prisma.ieltsTest.findUnique({
      where: { id: testId },
      include: {
        audienceClassroom: { select: { teacherId: true, isArchived: true } },
        sections: {
          orderBy: { orderIndex: "asc" },
          include: {
            groups: {
              orderBy: { orderIndex: "asc" },
              include: {
                questions: { orderBy: { orderIndex: "asc" } },
              },
            },
          },
        },
      },
    });
    if (!test) throw new AuthError(404, "Test not found");
    const isTargetedTeacher =
      test.status === "PUBLISHED" &&
      test.audienceScope === "CLASSROOM" &&
      test.audienceClassroom?.teacherId === user.id &&
      !test.audienceClassroom?.isArchived;
    if (
      user.role !== "ADMIN" &&
      test.authorId !== user.id &&
      !(test.status === "PUBLISHED" && test.isTemplate) &&
      !isTargetedTeacher
    ) {
      throw new AuthError(403, "Forbidden");
    }

    const portable = {
      title: test.title,
      description: test.description,
      module: test.module,
      sections: test.sections.map((s) => ({
        skill: s.skill,
        durationMin: Math.max(1, Math.round(s.durationSec / 60)),
        ...(s.skill === "LISTENING" ? { audioMode: s.audioMode } : {}),
        instructions: s.instructions,
        ...(s.transcript ? { transcript: s.transcript } : {}),
        groups: s.groups.map((g) => ({
          title: g.title,
          instructions: g.instructions,
          passageText: g.passageText ?? "",
          ...(g.promptMetaJson
            ? { promptMeta: safeJsonParse<Record<string, unknown> | null>(g.promptMetaJson, null) }
            : {}),
          questions: g.questions.map((q) => ({
            questionNumber: q.questionNumber ?? q.orderIndex + 1,
            type: q.type,
            prompt: q.prompt,
            options: safeJsonParse<Array<{ key: string; label: string }>>(q.optionsJson, []),
            acceptedAnswers: safeJsonParse<string[]>(q.acceptedAnswersJson, []),
            ...(q.maxWords != null ? { maxWords: q.maxWords } : {}),
            points: q.points,
            ...(q.explanation ? { explanation: q.explanation } : {}),
          })),
        })),
      })),
    };

    const slug =
      test.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 60) || "ielts-mock-test";

    return new NextResponse(JSON.stringify(portable, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}.ielts.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

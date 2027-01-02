import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, requireRoleApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { buildVisibleIeltsTestsWhere, resolveAudienceTarget } from "@/lib/auth/audience";
import { IeltsTestInputSchema } from "@/lib/schemas";
import { assertOwnedFileAttachments } from "@/lib/storage/ownership";

export async function GET() {
  try {
    const user = await requireUserApi();
    if (!(await userHasIeltsAccess(user))) {
      throw new AuthError(403, "IELTS Practice is available only to students enrolled in an IELTS class.");
    }
    const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
    const where = buildVisibleIeltsTestsWhere(user, studentCtx);

    const tests = await prisma.ieltsTest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        title: true,
        description: true,
        module: true,
        status: true,
        audienceScope: true,
        audienceClassroomId: true,
        audienceStudentId: true,
        isTemplate: true,
        createdAt: true,
        sections: {
          orderBy: { orderIndex: "asc" },
          select: {
            skill: true,
            durationSec: true,
            groups: { select: { _count: { select: { questions: true } } } },
          },
        },
        _count: { select: { attempts: true, assignments: true } },
      },
    });

    return NextResponse.json({
      tests: tests.map((t) => ({
        ...t,
        sections: t.sections.map((s) => ({
          skill: s.skill,
          durationSec: s.durationSec,
          questionCount: s.groups.reduce((sum, g) => sum + g._count.questions, 0),
        })),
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
    const parsed = IeltsTestInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid IELTS test payload" },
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
      d.sections.flatMap((s) => [
        s.skill === "LISTENING" ? s.audioFileId : null,
        ...s.groups.flatMap((g) => [
          g.mediaFileId,
          s.skill === "LISTENING" ? g.audioFileId : null,
        ]),
      ]),
      [],
      { allowAccessibleMaterials: true },
    );
    const test = await prisma.$transaction(async (tx) => {
      const created = await tx.ieltsTest.create({
        data: {
          authorId: user.id,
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
        const normalizedAudioMode =
          s.skill === "LISTENING" && s.audioMode === "PER_SECTION" ? "PER_SECTION" : "SINGLE";
        const sec = await tx.ieltsSection.create({
          data: {
            testId: created.id,
            skill: s.skill,
            orderIndex: si,
            durationSec: s.durationSec,
            audioMode: normalizedAudioMode,
            audioFileId:
              s.skill === "LISTENING" && normalizedAudioMode === "SINGLE"
                ? (s.audioFileId ?? null)
                : null,
            instructions: s.instructions,
            transcript: s.skill === "LISTENING" ? (s.transcript ?? null) : null,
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
              audioFileId:
                s.skill === "LISTENING" && normalizedAudioMode === "PER_SECTION"
                  ? (g.audioFileId ?? null)
                  : null,
              promptMetaJson: g.promptMeta ? JSON.stringify(g.promptMeta) : null,
            },
          });
          for (let qi = 0; qi < g.questions.length; qi++) {
            const q = g.questions[qi];
            const normalizedOptions =
              q.options.length > 0
                ? q.options
                : q.type === "TRUE_FALSE_NOT_GIVEN"
                  ? [
                      { key: "TRUE", label: "TRUE" },
                      { key: "FALSE", label: "FALSE" },
                      { key: "NOT GIVEN", label: "NOT GIVEN" },
                    ]
                  : q.type === "YES_NO_NOT_GIVEN"
                    ? [
                        { key: "YES", label: "YES" },
                        { key: "NO", label: "NO" },
                        { key: "NOT GIVEN", label: "NOT GIVEN" },
                      ]
                    : [];
            await tx.question.create({
              data: {
                groupId: grp.id,
                orderIndex: qi,
                questionNumber: q.questionNumber ?? qi + 1,
                type: q.type,
                prompt: q.prompt,
                optionsJson: normalizedOptions.length > 0 ? JSON.stringify(normalizedOptions) : null,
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
      return created;
    });

    return NextResponse.json({ test }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

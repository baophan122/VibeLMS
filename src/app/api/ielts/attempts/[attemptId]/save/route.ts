import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { EXAM_GRACE_WINDOW_MS, isWithinDeadline } from "@/lib/ielts/timer";
import { countWords } from "@/lib/ielts/answer-grader";
import { isSectionLockedBack, isSectionResponseForbidden } from "@/lib/ielts/exam-policy";
import { filterSectionsForAttempt } from "@/lib/ielts/attempt-scope";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { normalizeLineEndings } from "@/lib/grading/annotations";
import { assertOwnedFileAttachments } from "@/lib/storage/ownership";

const SaveSchema = z.object({
  currentSkill: z.enum(["LISTENING", "READING", "WRITING", "SPEAKING"]).optional(),
  highlights: z
    .array(z.unknown())
    .max(500)
    .refine((arr) => JSON.stringify(arr).length <= 200_000, {
      message: "Highlights payload is too large",
    })
    .optional(),
  listeningAudioPlayed: z.literal(true).optional(),
  listeningPlayedGroupIds: z.array(z.string().min(1).max(128)).max(30).optional(),
  responses: z
    .array(
      z.object({
        questionId: z.string().min(1).max(128),
        skill: z.enum(["LISTENING", "READING", "WRITING", "SPEAKING"]),
        responseText: z.string().max(30_000).nullable().optional(),
        selectedOptions: z.array(z.string().max(120)).max(30).nullable().optional(),
        fileAssetId: z.string().max(128).nullable().optional(),
        flagged: z.boolean().optional(),
      }),
    )
    .max(200)
    .optional()
    .default([]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ attemptId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { attemptId } = await context.params;

    const attempt = await prisma.ieltsAttempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        studentId: true,
        status: true,
        mode: true,
        currentSkill: true,
        expiresAt: true,
        listeningPlayedGroupIdsJson: true,
        selectedGroupIdsJson: true,
        assignment: { select: { lockSections: true, dueAt: true } },
        test: {
          select: {
            sections: {
              orderBy: { orderIndex: "asc" },
              select: {
                skill: true,
                durationSec: true,
                groups: {
                  orderBy: { orderIndex: "asc" },
                  select: {
                    id: true,
                    questions: { select: { id: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!attempt) throw new AuthError(404, "Attempt not found");
    if (attempt.studentId !== user.id && user.role !== "ADMIN") {
      throw new AuthError(403, "Forbidden");
    }
    if (user.role === "STUDENT" && !(await userHasIeltsAccess(user))) {
      throw new AuthError(403, "IELTS Practice is available only for students enrolled in an IELTS class.");
    }
    if (attempt.status !== "IN_PROGRESS" && attempt.status !== "REVISION_REQUESTED") {
      throw new AuthError(409, "Attempt has already been submitted");
    }
    if (attempt.status === "IN_PROGRESS" && !isWithinDeadline(attempt.expiresAt, attempt.mode)) {
      throw new AuthError(409, "Exam time has expired");
    }
    if (
      attempt.status === "IN_PROGRESS" &&
      attempt.mode === "PRACTICE" &&
      user.role === "STUDENT" &&
      attempt.assignment?.dueAt &&
      Date.now() > attempt.assignment.dueAt.getTime() + EXAM_GRACE_WINDOW_MS
    ) {
      throw new AuthError(409, "Assignment deadline has passed");
    }

    const body = await readJsonBody(request);
    const parsed = SaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid save payload" }, { status: 400 });
    }

    const d = parsed.data;
    // Deduplicate incoming responses by questionId (last write wins) to avoid redundant transaction work
    const dedupedResponsesMap = new Map<string, (typeof d.responses)[number]>();
    for (const r of d.responses) {
      dedupedResponsesMap.set(r.questionId, r);
    }
    const dedupedResponses = Array.from(dedupedResponsesMap.values());

    // Unlock sections during REVISION_REQUESTED so students can revise earlier skills
    const lockSections =
      attempt.status === "REVISION_REQUESTED"
        ? false
        : Boolean(attempt.assignment?.lockSections);
    const scopedSections = filterSectionsForAttempt(
      attempt.test.sections,
      attempt.selectedGroupIdsJson,
    ).sections;
    const orderedSkills = scopedSections.map((s) => s.skill);
    const listeningGroupIds = new Set<string>();
    const questionSkillMap = new Map<string, string>();
    for (const sec of scopedSections) {
      for (const grp of sec.groups) {
        if (sec.skill === "LISTENING") {
          listeningGroupIds.add(grp.id);
        }
        for (const q of grp.questions) {
          questionSkillMap.set(q.id, sec.skill);
        }
      }
    }

    if (d.currentSkill && !orderedSkills.includes(d.currentSkill)) {
      throw new AuthError(400, "Invalid skill section for this IELTS attempt");
    }

    if (
      d.currentSkill &&
      isSectionLockedBack({
        orderedSkills,
        currentSkill: attempt.currentSkill,
        targetSkill: d.currentSkill,
        lockSections,
        mode: attempt.mode,
      })
    ) {
      throw new AuthError(403, "Cannot return to a locked section");
    }

    for (const r of dedupedResponses) {
      const authoritativeSkill = questionSkillMap.get(r.questionId);
      if (!authoritativeSkill) {
        throw new AuthError(400, "Invalid question for this IELTS attempt");
      }
      if (
        isSectionResponseForbidden({
          orderedSkills,
          currentSkill: attempt.currentSkill,
          nextSkill: d.currentSkill,
          responseSkill: authoritativeSkill,
          lockSections,
          mode: attempt.mode,
        })
      ) {
        throw new AuthError(403, "Cannot modify answers in a locked section");
      }
    }

    // Verify any referenced fileAssetIds belong to this user (or are already linked to this attempt)
    const candidateFileIds = [
      ...new Set(dedupedResponses.map((r) => r.fileAssetId).filter((id): id is string => Boolean(id))),
    ];
    if (candidateFileIds.length > 0 && user.role !== "ADMIN") {
      const existingFiles = await prisma.ieltsResponse.findMany({
        where: { attemptId, fileAssetId: { not: null } },
        select: { fileAssetId: true },
      });
      await assertOwnedFileAttachments(
        user,
        candidateFileIds,
        existingFiles.map((f) => f.fileAssetId).filter((id): id is string => Boolean(id)),
      );
    }

    await prisma.$transaction(async (tx) => {
      // Acquire SQLite write lock first and atomically verify attempt is still editable
      const editable = await tx.ieltsAttempt.updateMany({
        where: { id: attemptId, status: { in: ["IN_PROGRESS", "REVISION_REQUESTED"] } },
        data: { updatedAt: new Date() },
      });
      if (editable.count === 0) {
        throw new AuthError(409, "Attempt has already been submitted");
      }

      const freshAttempt = await tx.ieltsAttempt.findUnique({
        where: { id: attemptId },
        select: {
          status: true,
          mode: true,
          expiresAt: true,
          currentSkill: true,
          listeningPlayedGroupIdsJson: true,
          assignment: { select: { lockSections: true, dueAt: true } },
        },
      });
      if (!freshAttempt) {
        throw new AuthError(404, "Attempt not found");
      }
      if (
        freshAttempt.status === "IN_PROGRESS" &&
        !isWithinDeadline(freshAttempt.expiresAt, freshAttempt.mode)
      ) {
        throw new AuthError(409, "Exam time has expired");
      }
      if (
        freshAttempt.status === "IN_PROGRESS" &&
        freshAttempt.mode === "PRACTICE" &&
        user.role === "STUDENT" &&
        freshAttempt.assignment?.dueAt &&
        Date.now() > freshAttempt.assignment.dueAt.getTime() + EXAM_GRACE_WINDOW_MS
      ) {
        throw new AuthError(409, "Assignment deadline has passed");
      }

      const freshLockSections =
        freshAttempt.status === "REVISION_REQUESTED"
          ? false
          : Boolean(freshAttempt.assignment?.lockSections);

      if (
        d.currentSkill &&
        isSectionLockedBack({
          orderedSkills,
          currentSkill: freshAttempt.currentSkill,
          targetSkill: d.currentSkill,
          lockSections: freshLockSections,
          mode: freshAttempt.mode,
        })
      ) {
        throw new AuthError(403, "Cannot return to a locked section");
      }

      for (const r of dedupedResponses) {
        const authoritativeSkill = questionSkillMap.get(r.questionId)!;
        if (
          isSectionResponseForbidden({
            orderedSkills,
            currentSkill: freshAttempt.currentSkill,
            nextSkill: d.currentSkill,
            responseSkill: authoritativeSkill,
            lockSections: freshLockSections,
            mode: freshAttempt.mode,
          })
        ) {
          throw new AuthError(403, "Cannot modify answers in a locked section");
        }
      }

      for (const r of dedupedResponses) {
        const authoritativeSkill = questionSkillMap.get(r.questionId)!;
        const text = r.responseText != null ? normalizeLineEndings(r.responseText) : null;
        const selectedJson =
          r.selectedOptions && r.selectedOptions.length > 0
            ? JSON.stringify(r.selectedOptions)
            : null;
        await tx.ieltsResponse.upsert({
          where: { attemptId_questionId: { attemptId, questionId: r.questionId } },
          update: {
            ...(r.responseText !== undefined ? { responseText: text, wordCount: countWords(text) } : {}),
            ...(r.selectedOptions !== undefined ? { selectedOptionsJson: selectedJson } : {}),
            ...(r.fileAssetId !== undefined ? { fileAssetId: r.fileAssetId } : {}),
            ...(r.flagged !== undefined ? { flagged: r.flagged } : {}),
          },
          create: {
            attemptId,
            questionId: r.questionId,
            skill: authoritativeSkill,
            responseText: text,
            wordCount: countWords(text),
            selectedOptionsJson: selectedJson,
            fileAssetId: r.fileAssetId ?? null,
            flagged: r.flagged ?? false,
          },
        });
      }

      const incomingPlayedGroupIds = (d.listeningPlayedGroupIds ?? []).filter((gid) =>
        listeningGroupIds.has(gid),
      );
      let nextPlayedGroupIdsJson: string | undefined;
      if (incomingPlayedGroupIds.length > 0) {
        const existingPlayed = safeJsonParse<string[]>(
          freshAttempt.listeningPlayedGroupIdsJson,
          [],
        );
        const merged = Array.from(new Set([...existingPlayed, ...incomingPlayedGroupIds]));
        nextPlayedGroupIdsJson = JSON.stringify(merged);
      }

      if (d.currentSkill || d.highlights || d.listeningAudioPlayed || nextPlayedGroupIdsJson) {
        const skillChanged = Boolean(d.currentSkill && d.currentSkill !== freshAttempt.currentSkill);
        await tx.ieltsAttempt.update({
          where: { id: attemptId },
          data: {
            ...(d.currentSkill ? { currentSkill: d.currentSkill } : {}),
            ...(skillChanged ? { sectionStartedAt: new Date() } : {}),
            ...(d.highlights ? { highlightsJson: JSON.stringify(d.highlights) } : {}),
            ...(d.listeningAudioPlayed ? { listeningAudioPlayed: true } : {}),
            ...(nextPlayedGroupIdsJson ? { listeningPlayedGroupIdsJson: nextPlayedGroupIdsJson } : {}),
          },
        });
      }
    });

    return NextResponse.json({ savedAt: new Date().toISOString() });
  } catch (error) {
    return handleApiError(error);
  }
}

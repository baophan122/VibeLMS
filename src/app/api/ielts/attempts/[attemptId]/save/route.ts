import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { isWithinDeadline } from "@/lib/ielts/timer";
import { countWords } from "@/lib/ielts/answer-grader";
import { normalizeLineEndings } from "@/lib/grading/annotations";

const SaveSchema = z.object({
  currentSkill: z.enum(["LISTENING", "READING", "WRITING", "SPEAKING"]).optional(),
  highlights: z.array(z.unknown()).optional(),
  responses: z
    .array(
      z.object({
        questionId: z.string(),
        skill: z.enum(["LISTENING", "READING", "WRITING", "SPEAKING"]),
        responseText: z.string().max(30_000).nullable().optional(),
        selectedOptions: z.array(z.string()).nullable().optional(),
        fileAssetId: z.string().nullable().optional(),
        flagged: z.boolean().optional(),
      }),
    )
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
      select: { id: true, studentId: true, status: true, mode: true, expiresAt: true },
    });
    if (!attempt) throw new AuthError(404, "Attempt not found");
    if (attempt.studentId !== user.id && user.role !== "ADMIN") {
      throw new AuthError(403, "Forbidden");
    }
    if (attempt.status !== "IN_PROGRESS") {
      throw new AuthError(409, "Attempt has already been submitted");
    }
    if (!isWithinDeadline(attempt.expiresAt, attempt.mode)) {
      throw new AuthError(409, "Exam time has expired");
    }

    const body = await request.json();
    const parsed = SaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid save payload" }, { status: 400 });
    }

    const d = parsed.data;

    // Verify any referenced fileAssetIds belong to this user (or are already linked to this attempt)
    const candidateFileIds = [
      ...new Set(d.responses.map((r) => r.fileAssetId).filter((id): id is string => Boolean(id))),
    ];
    if (candidateFileIds.length > 0 && user.role !== "ADMIN") {
      const existingFiles = await prisma.ieltsResponse.findMany({
        where: { attemptId, fileAssetId: { not: null } },
        select: { fileAssetId: true },
      });
      const alreadyLinked = new Set(existingFiles.map((f) => f.fileAssetId!).filter(Boolean));
      const toVerify = candidateFileIds.filter((id) => !alreadyLinked.has(id));
      if (toVerify.length > 0) {
        const ownedCount = await prisma.fileAsset.count({
          where: { id: { in: toVerify }, uploaderId: user.id },
        });
        if (ownedCount !== toVerify.length) {
          throw new AuthError(403, "Forbidden: invalid or unauthorized file attachment");
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      for (const r of d.responses) {
        const text = r.responseText != null ? normalizeLineEndings(r.responseText) : null;
        await tx.ieltsResponse.upsert({
          where: { attemptId_questionId: { attemptId, questionId: r.questionId } },
          update: {
            ...(r.responseText !== undefined ? { responseText: text, wordCount: countWords(text) } : {}),
            ...(r.selectedOptions !== undefined
              ? { selectedOptionsJson: r.selectedOptions ? JSON.stringify(r.selectedOptions) : null }
              : {}),
            ...(r.fileAssetId !== undefined ? { fileAssetId: r.fileAssetId } : {}),
            ...(r.flagged !== undefined ? { flagged: r.flagged } : {}),
          },
          create: {
            attemptId,
            questionId: r.questionId,
            skill: r.skill,
            responseText: text,
            wordCount: countWords(text),
            selectedOptionsJson: r.selectedOptions ? JSON.stringify(r.selectedOptions) : null,
            fileAssetId: r.fileAssetId ?? null,
            flagged: r.flagged ?? false,
          },
        });
      }

      if (d.currentSkill || d.highlights) {
        await tx.ieltsAttempt.update({
          where: { id: attemptId },
          data: {
            ...(d.currentSkill ? { currentSkill: d.currentSkill } : {}),
            ...(d.highlights ? { highlightsJson: JSON.stringify(d.highlights) } : {}),
          },
        });
      }
    });

    return NextResponse.json({ savedAt: new Date().toISOString() });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AuthError, handleApiError, readJsonBody, requireUserApi } from "@/lib/auth/guards";
import { canAuthenticatedUserReadFile } from "@/lib/storage/file-access";
import { checkRateLimit } from "@/lib/security/rate-limit";

const DictationProgressSchema = z.object({
  fileAssetId: z.string().min(1).max(64),
  materialId: z.string().min(1).max(64).nullable().optional(),
  ieltsTestId: z.string().min(1).max(64).nullable().optional(),
  title: z.string().trim().max(240).optional(),
  completedSegments: z.number().int().min(0).max(5000),
  totalSegments: z.number().int().min(1).max(5000),
  perfectSegments: z.number().int().min(0).max(5000).optional(),
  avgAccuracy: z.number().min(0).max(100),
  sessionFinished: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    const limit = checkRateLimit(`dictation-progress:${user.id}`, 120, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again shortly." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const body = await readJsonBody<Record<string, unknown>>(request);
    const parsed = DictationProgressSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid dictation progress payload" },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const asset = await prisma.fileAsset.findUnique({
      where: { id: data.fileAssetId },
      select: { id: true, uploaderId: true, originalName: true },
    });
    if (!asset) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    const allowed = await canAuthenticatedUserReadFile(user, asset);
    if (!allowed) {
      throw new AuthError(403, "Forbidden");
    }

    const safeCompleted = Math.min(data.completedSegments, data.totalSegments);
    const safePerfect = Math.min(data.perfectSegments ?? 0, safeCompleted);
    const roundedAvg = Math.round(data.avgAccuracy * 10) / 10;
    const isComplete = safeCompleted >= data.totalSegments;

    const existing = await prisma.dictationAttempt.findUnique({
      where: { userId_fileAssetId: { userId: user.id, fileAssetId: asset.id } },
    });

    const nextBest = existing ? Math.max(existing.bestAccuracy, roundedAvg) : roundedAvg;
    const row = existing
      ? await prisma.dictationAttempt.update({
          where: { id: existing.id },
          data: {
            title: data.title || existing.title || asset.originalName,
            materialId: data.materialId ?? existing.materialId,
            ieltsTestId: data.ieltsTestId ?? existing.ieltsTestId,
            completedSegments: Math.max(existing.completedSegments, safeCompleted),
            totalSegments: data.totalSegments,
            perfectSegments: Math.max(existing.perfectSegments, safePerfect),
            avgAccuracy: roundedAvg,
            bestAccuracy: nextBest,
            attemptsCount: data.sessionFinished ? existing.attemptsCount + 1 : existing.attemptsCount,
            completedAt: isComplete ? existing.completedAt ?? new Date() : existing.completedAt,
          },
        })
      : await prisma.dictationAttempt.create({
          data: {
            userId: user.id,
            fileAssetId: asset.id,
            materialId: data.materialId ?? null,
            ieltsTestId: data.ieltsTestId ?? null,
            title: data.title || asset.originalName,
            completedSegments: safeCompleted,
            totalSegments: data.totalSegments,
            perfectSegments: safePerfect,
            avgAccuracy: roundedAvg,
            bestAccuracy: roundedAvg,
            attemptsCount: 1,
            completedAt: isComplete ? new Date() : null,
          },
        });

    return NextResponse.json({
      attempt: {
        id: row.id,
        fileAssetId: row.fileAssetId,
        completedSegments: row.completedSegments,
        totalSegments: row.totalSegments,
        avgAccuracy: row.avgAccuracy,
        bestAccuracy: row.bestAccuracy,
        attemptsCount: row.attemptsCount,
        completedAt: row.completedAt?.toISOString() ?? null,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import { BIO_MAX_LENGTH } from "@/lib/auth/profile-access";

const UpdateProfileSchema = z.object({
  bio: z.string().trim().max(BIO_MAX_LENGTH).optional(),
  targetBand: z
    .number()
    .min(4)
    .max(9)
    .refine((v) => Math.round(v * 2) === v * 2, "Target band must be in 0.5 increments")
    .nullable()
    .optional(),
  weeklyReviewGoal: z.number().int().min(5).max(1000).optional(),
  weeklyDaysGoal: z.number().int().min(1).max(7).optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireUserApi();
    const body = await request.json();
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? `Bio must be ${BIO_MAX_LENGTH} characters or fewer.` },
        { status: 400 },
      );
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(parsed.data.bio !== undefined ? { bio: parsed.data.bio } : {}),
        ...(parsed.data.targetBand !== undefined ? { targetBand: parsed.data.targetBand } : {}),
        ...(parsed.data.weeklyReviewGoal !== undefined
          ? { weeklyReviewGoal: parsed.data.weeklyReviewGoal }
          : {}),
        ...(parsed.data.weeklyDaysGoal !== undefined
          ? { weeklyDaysGoal: parsed.data.weeklyDaysGoal }
          : {}),
      },
      select: {
        id: true,
        bio: true,
        targetBand: true,
        weeklyReviewGoal: true,
        weeklyDaysGoal: true,
      },
    });

    return NextResponse.json({ profile: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

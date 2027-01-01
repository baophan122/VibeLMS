import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AuthError, requireUserApi, readJsonBody } from "@/lib/auth/guards";
import { BIO_MAX_LENGTH } from "@/lib/auth/profile-access";

const UpdateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .transform((s) => s.replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .min(2, "Name must be at least 2 characters.")
        .max(80, "Name must be 80 characters or fewer."),
    )
    .optional(),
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
    const body = await readJsonBody(request);
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const isNameError = firstIssue?.path[0] === "name";
      return NextResponse.json(
        {
          code: isNameError ? "INVALID_NAME" : "INVALID_INPUT",
          error:
            firstIssue?.message ??
            (isNameError
              ? "Name must be between 2 and 80 characters."
              : `Bio must be ${BIO_MAX_LENGTH} characters or fewer.`),
        },
        { status: 400 },
      );
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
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
        name: true,
        bio: true,
        targetBand: true,
        weeklyReviewGoal: true,
        weeklyDaysGoal: true,
      },
    });

    return NextResponse.json({ profile: updated });
  } catch (error) {
    if (error instanceof AuthError) {
      const code =
        error.code ?? (error.status === 400 ? "INVALID_INPUT" : "UPDATE_FAILED");
      return NextResponse.json({ code, error: error.message }, { status: error.status });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { code: "INVALID_INPUT", error: "Invalid JSON request body" },
        { status: 400 },
      );
    }
    console.error("[Profile PATCH Error]", error);
    return NextResponse.json(
      { code: "UPDATE_FAILED", error: "Unable to update profile right now." },
      { status: 500 },
    );
  }
}

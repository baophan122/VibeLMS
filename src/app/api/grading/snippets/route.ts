import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AuthError, requireRoleApi, readJsonBody, handleApiError } from "@/lib/auth/guards";
import { AnnotationCategorySchema } from "@/lib/schemas";

const MAX_SNIPPETS_PER_AUTHOR = 200;

const CreateSnippetSchema = z.object({
  title: z.string().trim().min(1).max(60),
  category: AnnotationCategorySchema.default("GRAMMAR"),
  comment: z.string().trim().min(1).max(1000),
  suggestion: z.string().trim().max(500).nullable().optional(),
});

export async function GET() {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const snippets = await prisma.feedbackSnippet.findMany({
      where: { authorId: user.id },
      orderBy: { createdAt: "desc" },
      take: MAX_SNIPPETS_PER_AUTHOR,
      select: {
        id: true,
        title: true,
        category: true,
        comment: true,
        suggestion: true,
      },
    });
    return NextResponse.json({ snippets });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const body = await readJsonBody(request);
    const parsed = CreateSnippetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid snippet" },
        { status: 400 },
      );
    }

    const snippet = await prisma.$transaction(async (tx) => {
      const count = await tx.feedbackSnippet.count({ where: { authorId: user.id } });
      if (count >= MAX_SNIPPETS_PER_AUTHOR) {
        throw new AuthError(
          400,
          `Maximum of ${MAX_SNIPPETS_PER_AUTHOR} saved feedback snippets reached.`,
        );
      }
      return tx.feedbackSnippet.create({
        data: {
          authorId: user.id,
          title: parsed.data.title,
          category: parsed.data.category,
          comment: parsed.data.comment,
          suggestion: parsed.data.suggestion ?? null,
        },
        select: {
          id: true,
          title: true,
          category: true,
          comment: true,
          suggestion: true,
        },
      });
    });
    return NextResponse.json({ snippet }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

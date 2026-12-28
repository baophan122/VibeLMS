import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ snippetId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { snippetId } = await context.params;
    const existing = await prisma.feedbackSnippet.findUnique({
      where: { id: snippetId },
      select: { id: true, authorId: true },
    });
    if (!existing) throw new AuthError(404, "Snippet not found");
    if (existing.authorId !== user.id && user.role !== "ADMIN") {
      throw new AuthError(403, "Forbidden");
    }
    await prisma.feedbackSnippet.delete({ where: { id: snippetId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

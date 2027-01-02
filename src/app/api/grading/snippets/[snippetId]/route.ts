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
    const deleted = await prisma.feedbackSnippet.deleteMany({
      where: {
        id: snippetId,
        ...(user.role !== "ADMIN" ? { authorId: user.id } : {}),
      },
    });
    if (deleted.count === 0) {
      throw new AuthError(404, "Snippet not found");
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

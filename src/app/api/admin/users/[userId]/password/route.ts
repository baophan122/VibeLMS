import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { recordAuditLog } from "@/lib/admin/audit";

const ResetPasswordSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const { userId } = await context.params;
    const body = await readJsonBody(request);
    const parsed = ResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid password" },
        { status: 400 },
      );
    }

    const exists = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (!exists) throw new AuthError(404, "User not found");

    const passwordHash = await hashPassword(parsed.data.password);
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      // Revoke all unused email-verification / password-reset tokens for this user
      await tx.authToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      });
      // Revoke existing sessions for target user if resetting someone else
      if (userId !== admin.id) {
        await tx.session.deleteMany({ where: { userId } });
      }
    });

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "USER_PASSWORD_RESET",
      target: exists.email,
      details: userId === admin.id ? "Self password reset" : "Password reset & sessions revoked",
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

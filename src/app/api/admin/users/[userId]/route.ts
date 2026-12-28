import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";

const PatchUserSchema = z.object({
  role: z.enum(["ADMIN", "TEACHER", "STUDENT"]).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const { userId } = await context.params;
    const body = await request.json();
    const parsed = PatchUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update" }, { status: 400 });
    }
    if (userId === admin.id && parsed.data.isActive === false) {
      throw new AuthError(400, "You cannot deactivate your own admin account");
    }
    if (userId === admin.id && parsed.data.role && parsed.data.role !== "ADMIN") {
      throw new AuthError(400, "You cannot remove your own admin role");
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: parsed.data,
      select: { id: true, name: true, email: true, role: true, isActive: true },
    });
    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "USER_UPDATED",
      target: updated.email,
      details: JSON.stringify(parsed.data),
    });
    return NextResponse.json({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

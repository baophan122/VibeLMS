import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { generateUniqueTeacherCode } from "@/lib/auth/student-category";
import { recordAuditLog } from "@/lib/admin/audit";
import { pickAvatarColor } from "@/lib/utils";

const AdminCreateUserSchema = z.object({
  name: z.string().min(2).max(80).trim(),
  email: z.string().email().trim().toLowerCase(),
  password: z.string().min(8).max(128),
  role: z.enum(["ADMIN", "TEACHER", "STUDENT"]),
});

export async function GET() {
  try {
    await requireRoleApi(["ADMIN"]);
    const users = await prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        teacherCode: true,
        assignedTeacherId: true,
        avatarColor: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: {
            taughtClassrooms: true,
            memberships: true,
            ieltsAttempts: true,
          },
        },
      },
    });
    return NextResponse.json({ users });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const body = await request.json();
    const parsed = AdminCreateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid user" }, { status: 400 });
    }
    const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (existing) {
      return NextResponse.json({ error: "Email already exists" }, { status: 409 });
    }
    const teacherCode =
      parsed.data.role === "TEACHER"
        ? await generateUniqueTeacherCode()
        : null;
    const user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash: await hashPassword(parsed.data.password),
        role: parsed.data.role,
        teacherCode,
        emailVerifiedAt: new Date(),
        avatarColor: pickAvatarColor(parsed.data.email),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarColor: true,
        avatarFileId: true,
        teacherCode: true,
        isActive: true,
        createdAt: true,
      },
    });
    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "USER_CREATED",
      target: user.email,
      details: `Role: ${user.role}`,
    });
    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, readJsonBody, handleApiError } from "@/lib/auth/guards";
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
      take: 1000,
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
    const body = await readJsonBody(request);
    const parsed = AdminCreateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid user" }, { status: 400 });
    }
    const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (existing) {
      return NextResponse.json({ error: "Email already exists" }, { status: 409 });
    }
    let teacherCode =
      parsed.data.role === "TEACHER"
        ? await generateUniqueTeacherCode()
        : null;
    const passwordHash = await hashPassword(parsed.data.password);
    let user;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        user = await prisma.user.create({
          data: {
            name: parsed.data.name,
            email: parsed.data.email,
            passwordHash,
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
        break;
      } catch (err) {
        const isUniqueCollision = Boolean(
          err &&
            typeof err === "object" &&
            "code" in err &&
            (err as { code?: string }).code === "P2002",
        );
        if (isUniqueCollision) {
          const emailConflict = await prisma.user.findUnique({
            where: { email: parsed.data.email },
            select: { id: true },
          });
          if (emailConflict) {
            return NextResponse.json({ error: "Email already exists" }, { status: 409 });
          }
          if (parsed.data.role === "TEACHER" && attempt < 2) {
            teacherCode = await generateUniqueTeacherCode();
            continue;
          }
          return NextResponse.json({ error: "Email already exists" }, { status: 409 });
        }
        throw err;
      }
    }
    if (!user) {
      return NextResponse.json({ error: "Unable to create user" }, { status: 500 });
    }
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

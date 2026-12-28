import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError, AuthError } from "@/lib/auth/guards";

const AddMemberSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const body = await request.json();
    const parsed = AddMemberSchema.safeParse(body);
    if (!parsed.success) throw new AuthError(400, "Enter a valid student email");

    const student = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true, name: true, email: true, role: true, avatarColor: true },
    });
    if (!student) throw new AuthError(404, "No VibeLMS account found with that email");
    if (student.role !== "STUDENT") {
      throw new AuthError(400, "Only student accounts can be enrolled in a classroom");
    }

    await prisma.classroomMember.upsert({
      where: { classroomId_studentId: { classroomId, studentId: student.id } },
      update: {},
      create: { classroomId, studentId: student.id },
    });

    return NextResponse.json({ member: student }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const { searchParams } = new URL(request.url);
    const studentId = searchParams.get("studentId");
    if (!studentId) throw new AuthError(400, "Missing studentId query parameter");

    await prisma.classroomMember.deleteMany({
      where: { classroomId, studentId },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

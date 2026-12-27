import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";

const JoinSchema = z.object({
  joinCode: z.string().min(3).max(20).trim().toUpperCase(),
});

export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    const body = await request.json();
    const parsed = JoinSchema.safeParse(body);
    if (!parsed.success) {
      throw new AuthError(400, "Enter a valid classroom join code");
    }

    const classroom = await prisma.classroom.findUnique({
      where: { joinCode: parsed.data.joinCode },
      select: { id: true, title: true, teacherId: true, joinEnabled: true, isArchived: true },
    });

    if (!classroom || classroom.isArchived) {
      throw new AuthError(404, "No active classroom found for that join code");
    }
    if (!classroom.joinEnabled) {
      throw new AuthError(403, "Joining by code is currently disabled for this classroom");
    }
    if (classroom.teacherId === user.id) {
      return NextResponse.json({ classroom, alreadyMember: true });
    }

    const existing = await prisma.classroomMember.findUnique({
      where: { classroomId_studentId: { classroomId: classroom.id, studentId: user.id } },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json({ classroom, alreadyMember: true });
    }

    await prisma.classroomMember.create({
      data: { classroomId: classroom.id, studentId: user.id },
    });

    await prisma.notification.create({
      data: {
        userId: classroom.teacherId,
        type: "STUDENT_JOINED",
        title: `${user.name} joined ${classroom.title}`,
        body: `Enrolled using join code ${parsed.data.joinCode}.`,
        href: `/classrooms/${classroom.id}/students`,
      },
    });

    return NextResponse.json({ classroom, alreadyMember: false }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

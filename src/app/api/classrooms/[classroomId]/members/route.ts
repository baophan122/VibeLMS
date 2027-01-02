import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { assignStudentPlacement, removeStudentFromClassroom } from "@/lib/classrooms/placement";
import { invalidateFileReadGrantsForUser } from "@/lib/storage/file-access";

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
    const classroom = await requireClassroomAccess(user, classroomId, "manage");
    if (classroom.isArchived) {
      throw new AuthError(400, "Cannot enroll students into an archived classroom");
    }

    const body = await readJsonBody(request);
    const parsed = AddMemberSchema.safeParse(body);
    if (!parsed.success) throw new AuthError(400, "Enter a valid student email");

    const enrolledMember = await prisma.$transaction(async (tx) => {
      const student = await tx.user.findUnique({
        where: { email: parsed.data.email },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          assignedTeacherId: true,
          avatarColor: true,
          memberships: {
            where: { classroom: { isArchived: false } },
            select: { classroomId: true, classroom: { select: { title: true } } },
          },
        },
      });
      if (!student) throw new AuthError(404, "No account found with that email");
      if (student.role !== "STUDENT") {
        throw new AuthError(400, "Only student accounts can be enrolled in a classroom");
      }
      if (!student.isActive) {
        throw new AuthError(400, "Cannot enroll an inactive student account");
      }

      const otherClasses = student.memberships.filter((m) => m.classroomId !== classroomId);
      if (otherClasses.length > 0 && user.role !== "ADMIN") {
        throw new AuthError(
          409,
          `This student is already enrolled in "${otherClasses[0].classroom.title}". Switching classes requires administrator approval.`,
        );
      }

      if (
        user.role !== "ADMIN" &&
        student.assignedTeacherId &&
        student.assignedTeacherId !== classroom.teacherId
      ) {
        throw new AuthError(
          409,
          "This student is currently assigned to another teacher. Reassigning requires administrator approval.",
        );
      }

      await assignStudentPlacement(tx, {
        studentId: student.id,
        classroomId,
        assignedTeacherId: classroom.teacherId,
        actorId: user.id,
        replaceExistingClassroom: user.role === "ADMIN",
        cancelPendingRequests: true,
      });

      return {
        id: student.id,
        name: student.name,
        email: student.email,
        role: student.role,
        avatarColor: student.avatarColor,
      };
    });

    invalidateFileReadGrantsForUser(enrolledMember.id);

    return NextResponse.json(
      { member: enrolledMember },
      { status: 201 },
    );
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
    const classroom = await requireClassroomAccess(user, classroomId, "manage");

    const { searchParams } = new URL(request.url);
    const studentId = searchParams.get("studentId");
    if (!studentId) throw new AuthError(400, "Missing studentId query parameter");

    await prisma.$transaction(async (tx) => {
      await removeStudentFromClassroom(tx, {
        classroomId,
        classroomTeacherId: classroom.teacherId,
        studentId,
      });
    });

    invalidateFileReadGrantsForUser(studentId);

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

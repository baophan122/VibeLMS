import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError } from "@/lib/auth/guards";
import {
  STUDENT_NOTE_MAX_LENGTH,
  canManageStudentNotes,
  canModifyStudentNote,
} from "@/lib/auth/profile-access";

const CreateNoteSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Please enter a note.")
    .max(STUDENT_NOTE_MAX_LENGTH, `Note must be ${STUDENT_NOTE_MAX_LENGTH} characters or fewer.`),
});

async function resolveStudentAccess(viewerId: string, viewerRole: "ADMIN" | "TEACHER" | "STUDENT", studentId: string) {
  const student = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      role: true,
      assignedTeacherId: true,
      memberships: {
        where: { classroom: { isArchived: false } },
        select: { classroom: { select: { teacherId: true } } },
      },
    },
  });

  if (!student || student.role !== "STUDENT") {
    return { status: 404 as const };
  }

  const teachesTargetStudent =
    viewerRole === "TEACHER" &&
    (student.assignedTeacherId === viewerId ||
      student.memberships.some((m) => m.classroom.teacherId === viewerId));

  if (
    !canManageStudentNotes({
      viewerRole,
      targetRole: student.role,
      teachesTargetStudent,
    })
  ) {
    return { status: 403 as const };
  }

  return { status: 200 as const, teachesTargetStudent };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ studentId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { studentId } = await context.params;
    const access = await resolveStudentAccess(user.id, user.role, studentId);
    if (access.status === 404) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }
    if (access.status === 403) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const notes = await prisma.studentNote.findMany({
      where: { studentId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        content: true,
        createdAt: true,
        updatedAt: true,
        authorId: true,
        author: {
          select: {
            id: true,
            name: true,
            role: true,
            avatarColor: true,
            avatarFileId: true,
          },
        },
      },
    });

    return NextResponse.json({
      notes: notes.map((n) => ({
        id: n.id,
        content: n.content,
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
        author: n.author,
        canModify: canModifyStudentNote({
          viewerId: user.id,
          viewerRole: user.role,
          noteAuthorId: n.authorId,
          teachesTargetStudent: access.teachesTargetStudent,
        }),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ studentId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { studentId } = await context.params;
    const access = await resolveStudentAccess(user.id, user.role, studentId);
    if (access.status === 404) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }
    if (access.status === 403) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await readJsonBody(request);
    const parsed = CreateNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid note content." },
        { status: 400 },
      );
    }

    const created = await prisma.studentNote.create({
      data: {
        studentId,
        authorId: user.id,
        content: parsed.data.content,
      },
      select: {
        id: true,
        content: true,
        createdAt: true,
        updatedAt: true,
        author: {
          select: {
            id: true,
            name: true,
            role: true,
            avatarColor: true,
            avatarFileId: true,
          },
        },
      },
    });

    return NextResponse.json(
      {
        note: {
          id: created.id,
          content: created.content,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
          author: created.author,
          canModify: true,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

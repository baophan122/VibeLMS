import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError } from "@/lib/auth/guards";
import {
  STUDENT_NOTE_MAX_LENGTH,
  canManageStudentNotes,
  canModifyStudentNote,
} from "@/lib/auth/profile-access";

const UpdateNoteSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Please enter a note.")
    .max(STUDENT_NOTE_MAX_LENGTH, `Note must be ${STUDENT_NOTE_MAX_LENGTH} characters or fewer.`),
});

async function resolveNoteAccess(
  viewerId: string,
  viewerRole: "ADMIN" | "TEACHER" | "STUDENT",
  studentId: string,
  noteId: string,
) {
  const [student, note] = await Promise.all([
    prisma.user.findUnique({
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
    }),
    prisma.studentNote.findFirst({
      where: { id: noteId, studentId },
      select: { id: true, authorId: true },
    }),
  ]);

  if (!student || student.role !== "STUDENT" || !note) {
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
    }) ||
    !canModifyStudentNote({
      viewerId,
      viewerRole,
      noteAuthorId: note.authorId,
      teachesTargetStudent,
    })
  ) {
    return { status: 403 as const };
  }

  return { status: 200 as const };
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ studentId: string; noteId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { studentId, noteId } = await context.params;
    const access = await resolveNoteAccess(user.id, user.role, studentId, noteId);
    if (access.status === 404) {
      return NextResponse.json({ error: "Note not found" }, { status: 404 });
    }
    if (access.status === 403) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await readJsonBody(request);
    const parsed = UpdateNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid note content." },
        { status: 400 },
      );
    }

    const updated = await prisma.studentNote.update({
      where: { id: noteId },
      data: { content: parsed.data.content },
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

    return NextResponse.json({
      note: {
        id: updated.id,
        content: updated.content,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
        author: updated.author,
        canModify: true,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ studentId: string; noteId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { studentId, noteId } = await context.params;
    const access = await resolveNoteAccess(user.id, user.role, studentId, noteId);
    if (access.status === 404) {
      return NextResponse.json({ error: "Note not found" }, { status: 404 });
    }
    if (access.status === 403) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.studentNote.delete({ where: { id: noteId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

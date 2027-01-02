import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";

export const getClassroomShell = cache(async (classroomId: string) => {
  return prisma.classroom.findUnique({
    where: { id: classroomId },
    select: {
      id: true,
      title: true,
      description: true,
      levelLabel: true,
      accentColor: true,
      joinCode: true,
      joinEnabled: true,
      isIeltsClass: true,
      isArchived: true,
      teacherId: true,
      teacher: { select: { name: true } },
      _count: { select: { members: true } },
    },
  });
});

export const isClassroomMember = cache(
  async (classroomId: string, studentId: string): Promise<boolean> => {
    const membership = await prisma.classroomMember.findUnique({
      where: { classroomId_studentId: { classroomId, studentId } },
      select: { id: true },
    });
    return Boolean(membership);
  },
);

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";

export async function GET() {
  try {
    const user = await requireUserApi();

    const where =
      user.role === "ADMIN"
        ? { status: "PENDING", toClassroom: { isArchived: false } }
        : user.role === "TEACHER"
          ? {
              status: "PENDING",
              kind: "IELTS_JOIN",
              toClassroom: { teacherId: user.id, isArchived: false },
            }
          : { studentId: user.id };

    const requests = await prisma.classroomRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        student: { select: { id: true, name: true, email: true } },
        fromClassroom: { select: { id: true, title: true } },
        toClassroom: { select: { id: true, title: true, isIeltsClass: true } },
      },
    });

    return NextResponse.json({
      requests: requests.map((r) => ({
        id: r.id,
        kind: r.kind,
        status: r.status,
        note: r.note,
        createdAt: r.createdAt.toISOString(),
        student: r.student,
        fromClassroom: r.fromClassroom,
        toClassroom: r.toClassroom,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

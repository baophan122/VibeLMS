import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError } from "@/lib/auth/guards";

export async function GET(
  _request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const [members, attemptAgg, assignments] = await Promise.all([
      prisma.classroomMember.findMany({
        where: { classroomId },
        take: 500,
        select: { studentId: true },
      }),
      prisma.ieltsAttempt.aggregate({
        where: {
          assignment: { classroomId },
          status: "GRADED",
        },
        _avg: {
          listeningBand: true,
          readingBand: true,
          writingBand: true,
          speakingBand: true,
          overallBand: true,
        },
        _count: { _all: true },
      }),
      prisma.assignment.findMany({
        where: { classroomId },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          id: true,
          title: true,
          submissions: {
            select: { studentId: true, status: true },
          },
        },
      }),
    ]);

    const enrolledIds = new Set(members.map((m) => m.studentId));
    const studentCount = members.length;

    const roundAvg = (v: number | null) =>
      typeof v === "number" ? Number(v.toFixed(2)) : null;

    return NextResponse.json({
      studentCount,
      gradedIeltsCount: attemptAgg._count._all,
      skillAverages: {
        listening: roundAvg(attemptAgg._avg.listeningBand),
        reading: roundAvg(attemptAgg._avg.readingBand),
        writing: roundAvg(attemptAgg._avg.writingBand),
        speaking: roundAvg(attemptAgg._avg.speakingBand),
        overall: roundAvg(attemptAgg._avg.overallBand),
      },
      assignmentCompletion: assignments.map((a) => {
        const submittedStudents = new Set(
          a.submissions
            .filter((s) => s.status !== "IN_PROGRESS" && enrolledIds.has(s.studentId))
            .map((s) => s.studentId),
        );
        const gradedStudents = new Set(
          a.submissions
            .filter((s) => s.status === "GRADED" && enrolledIds.has(s.studentId))
            .map((s) => s.studentId),
        );
        return {
          id: a.id,
          title: a.title,
          submitted: submittedStudents.size,
          graded: gradedStudents.size,
        };
      }),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

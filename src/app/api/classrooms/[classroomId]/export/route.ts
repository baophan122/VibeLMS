import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError } from "@/lib/auth/guards";

function csvCell(val: string | number | null | undefined): string {
  const s = val == null ? "" : String(val).replace(/\r?\n/g, " ");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const classroom = await prisma.classroom.findUnique({
      where: { id: classroomId },
      include: {
        members: {
          include: {
            student: { select: { id: true, name: true, email: true } },
          },
        },
        assignments: {
          orderBy: { createdAt: "asc" },
          include: {
            submissions: {
              select: { studentId: true, status: true, overallScore: true, maxScore: true },
            },
          },
        },
        ieltsAssignments: {
          orderBy: { createdAt: "asc" },
          include: {
            attempts: {
              select: {
                studentId: true,
                status: true,
                listeningBand: true,
                readingBand: true,
                writingBand: true,
                speakingBand: true,
                overallBand: true,
              },
            },
          },
        },
      },
    });
    if (!classroom) {
      return NextResponse.json({ error: "Classroom not found" }, { status: 404 });
    }

    const headers = [
      "Student Name",
      "Email",
      ...classroom.assignments.map((a) => `Exercise: ${a.title}`),
      ...classroom.ieltsAssignments.flatMap((ia) => [
        `IELTS ${ia.title} (L)`,
        `IELTS ${ia.title} (R)`,
        `IELTS ${ia.title} (W)`,
        `IELTS ${ia.title} (S)`,
        `IELTS ${ia.title} (Overall)`,
      ]),
    ];

    const lines = [
      headers.map(csvCell).join(","),
      ...classroom.members.map((m) => {
        const sId = m.student.id;
        const exCols = classroom.assignments.map((a) => {
          const sub = a.submissions.find((x) => x.studentId === sId);
          if (!sub) return "Not submitted";
          if (sub.overallScore != null) return `${sub.overallScore}/${sub.maxScore ?? "?"}`;
          return sub.status;
        });
        const ieltsCols = classroom.ieltsAssignments.flatMap((ia) => {
          const att = ia.attempts.find((x) => x.studentId === sId);
          if (!att) return ["", "", "", "", ""];
          return [
            att.listeningBand ?? "",
            att.readingBand ?? "",
            att.writingBand ?? "",
            att.speakingBand ?? "",
            att.overallBand ?? att.status,
          ];
        });
        return [m.student.name, m.student.email, ...exCols, ...ieltsCols].map(csvCell).join(",");
      }),
    ];

    const safeName = classroom.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "classroom";

    return new NextResponse("\uFEFF" + lines.join("\r\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}-gradebook.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

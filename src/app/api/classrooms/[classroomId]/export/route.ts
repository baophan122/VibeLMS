import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError } from "@/lib/auth/guards";
import { getClassroomVocabSummary } from "@/lib/vocab/teacher-progress";

function csvCell(val: string | number | null | undefined): string {
  const raw = val == null ? "" : String(val).replace(/\r?\n/g, " ");
  // Guard against spreadsheet formula injection (including leading whitespace before =,+,-,@,\t)
  const s = /^\s*[=+\-@\t]/.test(raw) && typeof val !== "number" ? `'${raw}` : raw;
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
              orderBy: [{ attemptNumber: "desc" }, { submittedAt: "desc" }],
              select: { studentId: true, status: true, overallScore: true, maxScore: true, attemptNumber: true },
            },
          },
        },
        ieltsAssignments: {
          orderBy: { createdAt: "asc" },
          include: {
            attempts: {
              orderBy: [{ submittedAt: "desc" }, { startedAt: "desc" }],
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

    const studentIds = classroom.members.map((m) => m.student.id);
    const vocabSummary = await getClassroomVocabSummary({
      classroomId,
      isIeltsClass: classroom.isIeltsClass,
      studentIds,
    });

    // Pre-index submissions and IELTS attempts by (assignmentId -> studentId -> rows)
    // to avoid O(students * assignments * rows) repeated filtering per CSV cell.
    const subsByAssignment = new Map(
      classroom.assignments.map((a) => {
        const byStudent = new Map<string, typeof a.submissions>();
        for (const s of a.submissions) {
          const list = byStudent.get(s.studentId);
          if (list) list.push(s);
          else byStudent.set(s.studentId, [s]);
        }
        return [a.id, byStudent] as const;
      }),
    );

    const attemptsByIeltsAssignment = new Map(
      classroom.ieltsAssignments.map((ia) => {
        const byStudent = new Map<string, typeof ia.attempts>();
        for (const att of ia.attempts) {
          const list = byStudent.get(att.studentId);
          if (list) list.push(att);
          else byStudent.set(att.studentId, [att]);
        }
        return [ia.id, byStudent] as const;
      }),
    );

    const headers = [
      "Student Name",
      "Email",
      "Vocab Mastered",
      "Vocab Reviews (7d)",
      "Vocab Streak (days)",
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
        const vs = vocabSummary.byStudent.get(sId);
        const exCols = classroom.assignments.map((a) => {
          const studentSubs = subsByAssignment.get(a.id)?.get(sId) ?? [];
          const sub =
            studentSubs.find((x) => x.status === "GRADED") ??
            studentSubs.find((x) => x.status !== "IN_PROGRESS") ??
            studentSubs[0];
          if (!sub) return "Not submitted";
          if (sub.status === "GRADED" && sub.overallScore != null) {
            return `${sub.overallScore}/${sub.maxScore ?? "?"}`;
          }
          return sub.status;
        });
        const ieltsCols = classroom.ieltsAssignments.flatMap((ia) => {
          const studentAtts = attemptsByIeltsAssignment.get(ia.id)?.get(sId) ?? [];
          const att =
            studentAtts.find((x) => x.status === "GRADED") ??
            studentAtts.find((x) => x.status !== "IN_PROGRESS") ??
            studentAtts[0];
          if (!att) return ["", "", "", "", ""];
          return [
            att.listeningBand ?? "",
            att.readingBand ?? "",
            att.writingBand ?? "",
            att.speakingBand ?? "",
            att.status === "GRADED" ? (att.overallBand ?? "") : att.status,
          ];
        });
        return [
          m.student.name,
          m.student.email,
          vs?.masteredCards ?? 0,
          vs?.reviews7d ?? 0,
          vs?.currentStreak ?? 0,
          ...exCols,
          ...ieltsCols,
        ]
          .map(csvCell)
          .join(",");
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

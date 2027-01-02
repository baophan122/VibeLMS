import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readOptionalJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getStudentCategoryContext, type StudentCategoryContext } from "@/lib/auth/student-category";
import {
  canStudentAccessIeltsTestByAudience,
  canTeacherUseIeltsTest,
} from "@/lib/auth/audience";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { computeExpiry } from "@/lib/ielts/timer";
import { evaluateIeltsAssignmentWindow } from "@/lib/ielts/exam-policy";
import {
  filterSectionsForAttempt,
  resolveAttemptScopeForAssignment,
} from "@/lib/ielts/attempt-scope";
import { createKeyedAsyncLock } from "@/lib/server/async-lock";

const StartSchema = z.object({
  mode: z.enum(["EXAM", "PRACTICE"]).default("EXAM"),
  assignmentId: z.string().nullable().optional(),
  selectedGroupIds: z.array(z.string().min(1).max(128)).max(100).nullable().optional(),
});

const withStartLock = createKeyedAsyncLock("ielts-start");

export async function POST(
  request: Request,
  context: { params: Promise<{ testId: string }> },
) {
  try {
    const user = await requireUserApi();
    const hasIelts = await userHasIeltsAccess(user);
    if (!hasIelts) {
      throw new AuthError(403, "IELTS Practice is available only to students enrolled in an IELTS class.");
    }
    const { testId } = await context.params;
    const body = await readOptionalJsonBody(request);
    const parsed = StartSchema.safeParse(body);
    if (!parsed.success) throw new AuthError(400, "Invalid mode");

    const settings = await getSiteSettings();
    if (parsed.data.mode === "PRACTICE" && !settings.enableIeltsPracticeMode) {
      throw new AuthError(403, "IELTS Practice Mode is currently disabled by your administrator");
    }

    const test = await prisma.ieltsTest.findUnique({
      where: { id: testId },
      include: {
        audienceClassroom: { select: { teacherId: true, isArchived: true } },
        sections: {
          orderBy: { orderIndex: "asc" },
          select: {
            skill: true,
            durationSec: true,
            audioMode: true,
            groups: {
              orderBy: { orderIndex: "asc" },
              select: {
                id: true,
                promptMetaJson: true,
                _count: { select: { questions: true } },
              },
            },
          },
        },
      },
    });
    if (!test || test.status !== "PUBLISHED") {
      throw new AuthError(404, "Published IELTS test not found");
    }
    if (test.sections.length === 0) {
      throw new AuthError(400, "This IELTS test has no sections configured");
    }
    if (user.role === "TEACHER" && !canTeacherUseIeltsTest(user, test)) {
      throw new AuthError(403, "Forbidden: you do not have access to this mock test");
    }

    let assignmentId = parsed.data.assignmentId ?? null;
    let assignWindow: { openAt: Date | null; dueAt: Date | null } | null = null;

    // Prevent students from bypassing active classroom assignment restrictions via the Practice Library URL
    if (!assignmentId && user.role === "STUDENT") {
      const activeClassroomAssign = await prisma.ieltsAssignment.findFirst({
        where: {
          testId,
          classroom: {
            isArchived: false,
            members: { some: { studentId: user.id } },
          },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (activeClassroomAssign) {
        assignmentId = activeClassroomAssign.id;
      }
    }

    let studentCtx: StudentCategoryContext | null = null;
    if (user.role === "STUDENT") {
      studentCtx = await getStudentCategoryContext(user.id);
      if (!canStudentAccessIeltsTestByAudience(user, test, studentCtx, Boolean(assignmentId))) {
        throw new AuthError(403, "You do not have access to this mock test");
      }
    }

    let assignMaxAttempts: number | null = null;
    let assignmentTeacherId: string | null = null;
    let assignedGroupIdsJson: string | null = null;
    if (assignmentId) {
      const assign = await prisma.ieltsAssignment.findUnique({
        where: { id: assignmentId },
        select: {
          id: true,
          testId: true,
          classroomId: true,
          openAt: true,
          dueAt: true,
          allowExam: true,
          allowPractice: true,
          maxAttempts: true,
          assignedGroupIdsJson: true,
          classroom: { select: { teacherId: true, isArchived: true } },
        },
      });
      if (!assign || assign.testId !== testId || assign.classroom.isArchived) {
        throw new AuthError(404, "IELTS assignment not found for this test");
      }
      if (user.role === "STUDENT") {
        const member = await prisma.classroomMember.findUnique({
          where: { classroomId_studentId: { classroomId: assign.classroomId, studentId: user.id } },
          select: { id: true },
        });
        if (!member) {
          throw new AuthError(403, "You are not enrolled in this classroom");
        }
      } else if (user.role === "TEACHER" && assign.classroom.teacherId !== user.id) {
        throw new AuthError(403, "Forbidden: assignment belongs to another teacher's classroom");
      }
      if (parsed.data.mode === "EXAM" && !assign.allowExam) {
        throw new AuthError(403, "Exam Mode is disabled for this assignment");
      }
      if (parsed.data.mode === "PRACTICE" && !assign.allowPractice) {
        throw new AuthError(403, "Practice Mode is disabled for this assignment");
      }
      assignMaxAttempts = assign.maxAttempts;
      assignWindow = { openAt: assign.openAt, dueAt: assign.dueAt };
      assignmentTeacherId = assign.classroom.teacherId;
      assignedGroupIdsJson = assign.assignedGroupIdsJson;
    }

    const activeClassroomTeacherId = studentCtx?.memberships?.[0]?.classroom.teacherId ?? null;
    const ownerTeacherId =
      assignmentTeacherId ??
      (user.role === "STUDENT"
        ? (studentCtx?.assignedTeacherId ?? activeClassroomTeacherId ?? test.authorId)
        : user.role === "TEACHER"
          ? user.id
          : test.authorId);

    const scopeResolution = resolveAttemptScopeForAssignment({
      sections: test.sections,
      assignmentId,
      assignedGroupIdsJson,
      mode: parsed.data.mode,
      requestedGroupIds: parsed.data.selectedGroupIds,
    });
    if (!scopeResolution.ok) {
      throw new AuthError(400, scopeResolution.error);
    }
    const selectedGroupIdsJson = scopeResolution.selectedGroupIds
      ? JSON.stringify(scopeResolution.selectedGroupIds)
      : null;
    const scopedSections = filterSectionsForAttempt(test.sections, selectedGroupIdsJson, {
      mode: parsed.data.mode,
    }).sections;

    const firstSection = scopedSections[0] ?? test.sections[0];
    const now = new Date();
    const totalDuration = scopedSections.reduce((sum, s) => sum + s.durationSec, 0);
    let expiresAt: Date | null = parsed.data.mode === "EXAM" ? computeExpiry(now, totalDuration) : null;
    if (
      expiresAt &&
      user.role === "STUDENT" &&
      assignWindow?.dueAt &&
      assignWindow.dueAt.getTime() < expiresAt.getTime()
    ) {
      expiresAt = assignWindow.dueAt;
    }
    const sectionDeadlines: Record<string, string> = {};
    if (parsed.data.mode === "EXAM") {
      let cursor = now.getTime();
      const capMs = expiresAt ? expiresAt.getTime() : Number.POSITIVE_INFINITY;
      for (const s of scopedSections) {
        cursor = Math.min(capMs, cursor + s.durationSec * 1000);
        sectionDeadlines[s.skill] = new Date(cursor).toISOString();
      }
    }

    const runStartTxn = () =>
      prisma.$transaction(async (tx) => {
        // Prevent opening Practice Mode (transcripts + immediate answer keys) while an EXAM attempt is active on the same test
        if (user.role === "STUDENT" && parsed.data.mode === "PRACTICE") {
          const activeExam = await tx.ieltsAttempt.findFirst({
            where: {
              testId,
              studentId: user.id,
              status: "IN_PROGRESS",
              mode: "EXAM",
            },
            select: { id: true },
          });
          if (activeExam) {
            throw new AuthError(
              409,
              "Complete or submit your active Exam Mode attempt on this test before starting Practice Mode.",
            );
          }
        }

        // Enforce assignment window before resuming an existing IN_PROGRESS PRACTICE attempt past dueAt
        if (parsed.data.mode === "PRACTICE" && assignWindow && user.role === "STUDENT") {
          const windowCheck = evaluateIeltsAssignmentWindow({
            openAt: assignWindow.openAt,
            dueAt: assignWindow.dueAt,
            now,
          });
          if (!windowCheck.allowed) {
            throw new AuthError(403, windowCheck.message);
          }
        }

        // Resume existing IN_PROGRESS attempt for the same test, assignment, & mode if present
        const resumable = await tx.ieltsAttempt.findFirst({
          where: {
            testId,
            assignmentId,
            studentId: user.id,
            status: "IN_PROGRESS",
            mode: parsed.data.mode,
          },
          orderBy: { startedAt: "desc" },
          select: { id: true },
        });
        if (resumable) {
          return { attemptId: resumable.id, resumed: true as const };
        }

        if (assignWindow && user.role === "STUDENT") {
          const windowCheck = evaluateIeltsAssignmentWindow({
            openAt: assignWindow.openAt,
            dueAt: assignWindow.dueAt,
            now,
          });
          if (!windowCheck.allowed) {
            throw new AuthError(403, windowCheck.message);
          }
        }

        let nextAttemptNumber = 1;
        if (assignmentId) {
          // Count ALL attempts (including any other active IN_PROGRESS mode) against maxAttempts for students,
          // while always computing nextAttemptNumber so TEACHER/ADMIN previews never collide on unique keys.
          const [totalAttemptsForAssignment, maxAgg] = await Promise.all([
            tx.ieltsAttempt.count({
              where: { assignmentId, studentId: user.id },
            }),
            tx.ieltsAttempt.aggregate({
              where: { assignmentId, studentId: user.id },
              _max: { attemptNumber: true },
            }),
          ]);
          if (
            user.role === "STUDENT" &&
            assignMaxAttempts != null &&
            totalAttemptsForAssignment >= assignMaxAttempts
          ) {
            throw new AuthError(409, `Maximum attempts (${assignMaxAttempts}) reached`);
          }
          nextAttemptNumber = (maxAgg._max.attemptNumber ?? 0) + 1;
        }

        const created = await tx.ieltsAttempt.create({
          data: {
            testId,
            assignmentId,
            studentId: user.id,
            ownerTeacherId,
            attemptNumber: nextAttemptNumber,
            mode: parsed.data.mode,
            status: "IN_PROGRESS",
            currentSkill: firstSection.skill,
            startedAt: now,
            sectionStartedAt: now,
            expiresAt,
            selectedGroupIdsJson,
            sectionDeadlinesJson:
              Object.keys(sectionDeadlines).length > 0 ? JSON.stringify(sectionDeadlines) : null,
          },
          select: { id: true },
        });

        // SQLite UNIQUE indexes allow multiple NULLs for unassigned attempts; deduplicate
        // any concurrent unassigned start inside the write-locked transaction.
        if (assignmentId === null) {
          const activeUnassigned = await tx.ieltsAttempt.findMany({
            where: {
              testId,
              assignmentId: null,
              studentId: user.id,
              status: "IN_PROGRESS",
              mode: parsed.data.mode,
            },
            orderBy: [{ startedAt: "asc" }, { id: "asc" }],
            select: { id: true },
          });
          if (activeUnassigned.length > 1 && activeUnassigned[0].id !== created.id) {
            await tx.ieltsAttempt.delete({ where: { id: created.id } });
            return { attemptId: activeUnassigned[0].id, resumed: true as const };
          }
        }

        return { attemptId: created.id, resumed: false as const };
      });

    // Serialize across modes for the same (user, test, assignment) to prevent EXAM+PRACTICE start races
    const lockKey = `${user.id}:${testId}:${assignmentId ?? "unassigned"}`;
    let result: { attemptId: string; resumed: boolean };
    try {
      result = await withStartLock(lockKey, runStartTxn);
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code?: string }).code === "P2002"
      ) {
        const concurrent = await prisma.ieltsAttempt.findFirst({
          where: {
            testId,
            assignmentId,
            studentId: user.id,
            status: "IN_PROGRESS",
            mode: parsed.data.mode,
          },
          orderBy: { startedAt: "desc" },
          select: { id: true },
        });
        if (concurrent) {
          return NextResponse.json({ attemptId: concurrent.id, resumed: true });
        }
        throw new AuthError(409, "Attempt was already started concurrently. Please retry.");
      }
      throw err;
    }

    return NextResponse.json(result, { status: result.resumed ? 200 : 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

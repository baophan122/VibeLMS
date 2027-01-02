import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  requireUserApi,
  requireRoleApi,
  readJsonBody,
  handleApiError,
  AuthError,
} from "@/lib/auth/guards";
import { assignStudentPlacement } from "@/lib/classrooms/placement";
import { recordAuditLog } from "@/lib/admin/audit";
import { invalidateFileReadGrantsForUser } from "@/lib/storage/file-access";

const DecisionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ requestId: string }> },
) {
  try {
    const reviewer = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { requestId } = await context.params;

    const body = await readJsonBody(request);
    const parsed = DecisionSchema.safeParse(body);
    if (!parsed.success) {
      throw new AuthError(400, "Invalid review action");
    }

    const reqRow = await prisma.classroomRequest.findUnique({
      where: { id: requestId },
      include: {
        student: { select: { id: true, name: true, email: true, role: true, isActive: true } },
        fromClassroom: { select: { id: true, title: true } },
        toClassroom: { select: { id: true, title: true, teacherId: true, isArchived: true } },
      },
    });
    if (!reqRow) throw new AuthError(404, "Request not found");
    if (reqRow.status !== "PENDING") {
      throw new AuthError(409, "This request has already been processed");
    }

    if (reqRow.kind === "CLASS_SWITCH") {
      if (reviewer.role !== "ADMIN") {
        throw new AuthError(403, "Only administrators can approve class switch requests");
      }
    } else if (reqRow.kind === "IELTS_JOIN") {
      if (reviewer.role !== "ADMIN" && reqRow.toClassroom.teacherId !== reviewer.id) {
        throw new AuthError(403, "Only the classroom teacher or an administrator can review this request");
      }
    } else {
      throw new AuthError(400, "Unsupported request type");
    }

    if (parsed.data.action === "REJECT") {
      const updated = await prisma.$transaction(async (tx) => {
        const res = await tx.classroomRequest.updateMany({
          where: { id: requestId, status: "PENDING" },
          data: { status: "REJECTED", reviewedById: reviewer.id, reviewedAt: new Date() },
        });
        if (res.count === 0) throw new AuthError(409, "This request has already been processed");

        await tx.notification.create({
          data: {
            userId: reqRow.studentId,
            type: "CLASS_REQUEST_RESULT",
            title: `Request for ${reqRow.toClassroom.title} was declined`,
            body: "Please contact your teacher or administrator if you have questions.",
            href: "/classrooms",
          },
        });
        return { id: requestId, status: "REJECTED" };
      });

      if (reviewer.role === "ADMIN") {
        await recordAuditLog({
          actorId: reviewer.id,
          actorEmail: reviewer.email,
          action: "CLASS_REQUEST_REJECTED",
          target: reqRow.student.email,
          details: `${reqRow.kind} -> ${reqRow.toClassroom.title}`,
        });
      }

      return NextResponse.json({ request: updated });
    }

    if (reqRow.toClassroom.isArchived) {
      throw new AuthError(400, "Target classroom is archived");
    }
    if (!reqRow.student.isActive) {
      throw new AuthError(400, "Cannot approve enrollment for an inactive student account");
    }
    if (reqRow.student.role !== "STUDENT") {
      throw new AuthError(400, "Only student accounts can be enrolled in a classroom");
    }

    // APPROVE
    const approved = await prisma.$transaction(async (tx) => {
      const reviewedAt = new Date();
      const [freshTarget, freshStudent] = await Promise.all([
        tx.classroom.findUnique({
          where: { id: reqRow.toClassroomId },
          select: { isArchived: true, teacherId: true },
        }),
        tx.user.findUnique({
          where: { id: reqRow.studentId },
          select: { role: true, isActive: true, assignedTeacherId: true },
        }),
      ]);
      if (!freshTarget || freshTarget.isArchived) {
        throw new AuthError(400, "Target classroom is archived");
      }
      if (reviewer.role !== "ADMIN" && freshTarget.teacherId !== reviewer.id) {
        throw new AuthError(
          403,
          "Only the classroom teacher or an administrator can review this request",
        );
      }
      if (!freshStudent || !freshStudent.isActive) {
        throw new AuthError(400, "Cannot approve enrollment for an inactive student account");
      }
      if (freshStudent.role !== "STUDENT") {
        throw new AuthError(400, "Only student accounts can be enrolled in a classroom");
      }

      const claim = await tx.classroomRequest.updateMany({
        where: { id: requestId, status: "PENDING" },
        data: { status: "APPROVED", reviewedById: reviewer.id, reviewedAt },
      });
      if (claim.count === 0) throw new AuthError(409, "This request has already been processed");

      if (reqRow.kind === "IELTS_JOIN" && reviewer.role !== "ADMIN") {
        // Ensure student hasn't joined another active class or another teacher in the meantime
        const existingOther = await tx.classroomMember.findFirst({
          where: {
            studentId: reqRow.studentId,
            classroomId: { not: reqRow.toClassroomId },
            classroom: { isArchived: false },
          },
          select: { id: true },
        });
        if (existingOther) {
          throw new AuthError(
            409,
            "Student is already enrolled in another class. An administrator must approve switching classes.",
          );
        }
        if (
          freshStudent.assignedTeacherId &&
          freshStudent.assignedTeacherId !== freshTarget.teacherId
        ) {
          throw new AuthError(
            409,
            "Student is currently assigned to another teacher. An administrator must approve reassignment.",
          );
        }
      }

      await assignStudentPlacement(tx, {
        studentId: reqRow.studentId,
        classroomId: reqRow.toClassroomId,
        assignedTeacherId: freshTarget.teacherId,
        actorId: reviewer.id,
        excludeRequestId: requestId,
        replaceExistingClassroom: true,
        cancelPendingRequests: true,
      });

      await tx.notification.create({
        data: {
          userId: reqRow.studentId,
          type: "CLASS_REQUEST_RESULT",
          title: `Approved: Welcome to ${reqRow.toClassroom.title}`,
          body: "Your class enrollment request has been approved.",
          href: `/classrooms/${reqRow.toClassroomId}`,
        },
      });

      return { id: requestId, status: "APPROVED" };
    });

    invalidateFileReadGrantsForUser(reqRow.studentId);

    if (reviewer.role === "ADMIN") {
      await recordAuditLog({
        actorId: reviewer.id,
        actorEmail: reviewer.email,
        action: "CLASS_REQUEST_APPROVED",
        target: reqRow.student.email,
        details: `${reqRow.kind}: ${reqRow.fromClassroom?.title ?? "None"} -> ${reqRow.toClassroom.title}`,
      });
    }

    return NextResponse.json({ request: approved });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ requestId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { requestId } = await context.params;

    const reqRow = await prisma.classroomRequest.findUnique({
      where: { id: requestId },
      select: { id: true, studentId: true, status: true },
    });
    if (!reqRow) throw new AuthError(404, "Request not found");
    if (user.role !== "ADMIN" && reqRow.studentId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }
    if (reqRow.status !== "PENDING") {
      throw new AuthError(409, "This request has already been processed");
    }

    const deleted = await prisma.classroomRequest.deleteMany({
      where: { id: requestId, status: "PENDING" },
    });
    if (deleted.count === 0) {
      throw new AuthError(409, "This request has already been processed");
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

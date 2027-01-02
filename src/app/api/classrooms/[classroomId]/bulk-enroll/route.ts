import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { requireUserApi, requireClassroomAccess, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { generateTempPassword, parseBulkEnrollText } from "@/lib/classrooms/bulk-enroll";
import { pickAvatarColor } from "@/lib/utils";

const BulkEnrollSchema = z.object({
  rawText: z.string().min(1).max(20000),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    let classroom: Awaited<ReturnType<typeof requireClassroomAccess>>;
    try {
      classroom = await requireClassroomAccess(user, classroomId, "manage");
    } catch (err) {
      if (err instanceof AuthError && err.status === 404) {
        throw new AuthError(404, err.message, "CLASSROOM_NOT_FOUND");
      }
      if (err instanceof AuthError && err.status === 403) {
        throw new AuthError(403, err.message, "FORBIDDEN");
      }
      throw err;
    }
    if (classroom.isArchived) {
      return NextResponse.json(
        {
          code: "CLASSROOM_ARCHIVED",
          error: "Cannot enroll students into an archived classroom.",
        },
        { status: 400 },
      );
    }

    const body = await readJsonBody(request);
    const parsed = BulkEnrollSchema.safeParse(body);
    if (!parsed.success || parsed.data.rawText.trim().length === 0) {
      return NextResponse.json(
        { code: "BULK_ENROLL_EMPTY", error: "Please paste at least one student." },
        { status: 400 },
      );
    }

    const { rows, errors } = parseBulkEnrollText(parsed.data.rawText);
    if (rows.length === 0) {
      return NextResponse.json(
        {
          code: "NO_VALID_EMAILS",
          error: errors[0] ?? "No valid email addresses found.",
          errors,
        },
        { status: 400 },
      );
    }
    if (rows.length > 100) {
      return NextResponse.json(
        {
          code: "BULK_ENROLL_LIMIT_EXCEEDED",
          error: "Please enroll at most 100 students per batch.",
        },
        { status: 400 },
      );
    }

    const createdAccounts: Array<{ name: string; email: string; tempPassword: string }> = [];
    const rowErrors = [...errors];
    const uniqueRows: typeof rows = [];
    const seenEmails = new Set<string>();
    for (const row of rows) {
      if (seenEmails.has(row.email)) continue;
      seenEmails.add(row.email);
      uniqueRows.push(row);
    }

    // Preload all existing users in one query, then hash passwords for new accounts in bounded parallel batches.
    const existingUsers = await prisma.user.findMany({
      where: { email: { in: uniqueRows.map((r) => r.email) } },
      select: { email: true },
    });
    const existingEmailSet = new Set(existingUsers.map((u) => u.email));
    const preparedCreds = new Map<string, { tempPassword: string; passwordHash: string }>();
    const newRows = uniqueRows.filter((r) => !existingEmailSet.has(r.email));
    const HASH_BATCH_SIZE = 6;
    for (let i = 0; i < newRows.length; i += HASH_BATCH_SIZE) {
      const slice = newRows.slice(i, i + HASH_BATCH_SIZE);
      const hashed = await Promise.all(
        slice.map(async (r) => {
          const tempPassword = generateTempPassword(10);
          const passwordHash = await hashPassword(tempPassword);
          return { email: r.email, tempPassword, passwordHash };
        }),
      );
      for (const h of hashed) {
        preparedCreds.set(h.email, { tempPassword: h.tempPassword, passwordHash: h.passwordHash });
      }
    }

    let enrolledCount = 0;
    await prisma.$transaction(async (tx) => {
      const txExisting = await tx.user.findMany({
        where: { email: { in: uniqueRows.map((r) => r.email) } },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          assignedTeacherId: true,
          memberships: {
            where: { classroom: { isArchived: false } },
            select: { classroomId: true, classroom: { select: { title: true } } },
          },
        },
      });
      const userByEmail = new Map(txExisting.map((u) => [u.email, u]));
      const enrolledStudentIds: string[] = [];
      const newlyEnrolledStudentIds: string[] = [];

      for (const row of uniqueRows) {
        let student = userByEmail.get(row.email);
        const alreadyInTargetClass = Boolean(
          student?.memberships.some((m) => m.classroomId === classroomId),
        );
        if (student && student.role !== "STUDENT") {
          rowErrors.push(`Skipped ${row.email}: account is not a student.`);
          continue;
        }
        if (student && !student.isActive) {
          rowErrors.push(`Skipped ${row.email}: student account is inactive.`);
          continue;
        }
        if (student) {
          const otherClasses = student.memberships.filter((m) => m.classroomId !== classroomId);
          if (otherClasses.length > 0 && user.role !== "ADMIN") {
            rowErrors.push(
              `Skipped ${row.email}: already enrolled in "${otherClasses[0].classroom.title}" (class switch requires admin approval).`,
            );
            continue;
          }
          if (
            user.role !== "ADMIN" &&
            student.assignedTeacherId &&
            student.assignedTeacherId !== classroom.teacherId
          ) {
            rowErrors.push(
              `Skipped ${row.email}: assigned to another teacher (reassignment requires admin approval).`,
            );
            continue;
          }
        }

        if (!student) {
          const prep = preparedCreds.get(row.email);
          const tempPassword = prep?.tempPassword ?? generateTempPassword(10);
          const passwordHash = prep?.passwordHash || (await hashPassword(tempPassword));
          const created = await tx.user.create({
            data: {
              email: row.email,
              name: row.name,
              passwordHash,
              role: "STUDENT",
              assignedTeacherId: classroom.teacherId,
              emailVerifiedAt: new Date(),
              avatarColor: pickAvatarColor(row.email),
              isActive: true,
            },
            select: { id: true, email: true, role: true, isActive: true, assignedTeacherId: true },
          });
          student = { ...created, memberships: [] };
          userByEmail.set(row.email, student);
          createdAccounts.push({ name: row.name, email: row.email, tempPassword });
        }

        if (user.role === "ADMIN") {
          await tx.classroomMember.deleteMany({
            where: {
              studentId: student.id,
              classroomId: { not: classroomId },
              classroom: { isArchived: false },
            },
          });
        }
        await tx.classroomMember.upsert({
          where: {
            classroomId_studentId: { classroomId, studentId: student.id },
          },
          update: {},
          create: { classroomId, studentId: student.id },
        });
        const activeCount = await tx.classroomMember.count({
          where: { studentId: student.id, classroom: { isArchived: false } },
        });
        if (activeCount > 1) {
          throw new AuthError(
            409,
            `Concurrent enrollment detected for ${row.email}. Please retry.`,
          );
        }
        enrolledStudentIds.push(student.id);
        if (!alreadyInTargetClass) {
          newlyEnrolledStudentIds.push(student.id);
        }
        enrolledCount++;
      }

      if (enrolledStudentIds.length > 0) {
        await tx.user.updateMany({
          where: { id: { in: enrolledStudentIds } },
          data: { assignedTeacherId: classroom.teacherId },
        });
      }
      if (newlyEnrolledStudentIds.length > 0) {
        await tx.classroomRequest.updateMany({
          where: { studentId: { in: newlyEnrolledStudentIds }, status: "PENDING" },
          data: { status: "REJECTED", reviewedById: user.id, reviewedAt: new Date() },
        });
      }
    }, { timeout: 30_000 });

    return NextResponse.json({
      enrolledCount,
      createdAccounts,
      errors: rowErrors,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

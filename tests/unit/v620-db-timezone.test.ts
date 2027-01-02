import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import {
  DEFAULT_TIMEZONE,
  formatDateKeyInTimeZone,
  getStartOfDayInTimeZone,
  isValidIanaTimeZone,
} from "@/lib/time/timezone";

vi.mock("server-only", () => ({}));

let mockedSessionCookieValue: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "vibelms_session" && mockedSessionCookieValue
        ? { value: mockedSessionCookieValue }
        : undefined,
    set: () => {},
  }),
}));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-v620-"));
const tmpDbPath = path.join(tmpDir, "test.db");
const tmpDbUrl = `file:${tmpDbPath.replace(/\\/g, "/")}`;

function applyAllMigrations(dbFile: string) {
  const sqlite = new Database(dbFile);
  sqlite.pragma("foreign_keys = ON");
  const migrationsRoot = path.resolve(process.cwd(), "prisma", "migrations");
  const dirs = fs
    .readdirSync(migrationsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const dir of dirs) {
    const sqlPath = path.join(migrationsRoot, dir, "migration.sql");
    if (fs.existsSync(sqlPath)) {
      sqlite.exec(fs.readFileSync(sqlPath, "utf8"));
    }
  }
  sqlite.close();
}

describe("timezone utilities (DST + local midnight)", () => {
  it("validates IANA timezones", () => {
    expect(DEFAULT_TIMEZONE).toBe("Asia/Ho_Chi_Minh");
    expect(isValidIanaTimeZone("Asia/Ho_Chi_Minh")).toBe(true);
    expect(isValidIanaTimeZone("America/New_York")).toBe(true);
    expect(isValidIanaTimeZone("UTC")).toBe(true);
    expect(isValidIanaTimeZone("")).toBe(false);
    expect(isValidIanaTimeZone("Mars/Olympus")).toBe(false);
  });

  it("computes local midnight across 16:59Z vs 17:00Z boundary in Asia/Ho_Chi_Minh", () => {
    const beforeMidnightVn = new Date("2026-12-28T16:59:59Z");
    const afterMidnightVn = new Date("2026-12-28T17:00:00Z");

    expect(formatDateKeyInTimeZone(beforeMidnightVn, "Asia/Ho_Chi_Minh")).toBe("2026-12-28");
    expect(formatDateKeyInTimeZone(afterMidnightVn, "Asia/Ho_Chi_Minh")).toBe("2026-12-29");

    expect(getStartOfDayInTimeZone(beforeMidnightVn, "Asia/Ho_Chi_Minh").toISOString()).toBe(
      "2026-12-27T17:00:00.000Z",
    );
    expect(getStartOfDayInTimeZone(afterMidnightVn, "Asia/Ho_Chi_Minh").toISOString()).toBe(
      "2026-12-28T17:00:00.000Z",
    );
  });

  it("computes exact local midnight across DST transitions in America/New_York", () => {
    // Spring forward: 2026-03-08 (EST -5 -> EDT -4 at 02:00 local)
    const springDay = new Date("2026-03-08T18:00:00Z");
    expect(getStartOfDayInTimeZone(springDay, "America/New_York").toISOString()).toBe(
      "2026-03-08T05:00:00.000Z",
    );
    const dayAfterSpring = new Date("2026-03-09T18:00:00Z");
    expect(getStartOfDayInTimeZone(dayAfterSpring, "America/New_York").toISOString()).toBe(
      "2026-03-09T04:00:00.000Z",
    );

    // Fall back: 2026-11-01 (EDT -4 -> EST -5 at 02:00 local)
    const fallDay = new Date("2026-11-01T18:00:00Z");
    expect(getStartOfDayInTimeZone(fallDay, "America/New_York").toISOString()).toBe(
      "2026-11-01T04:00:00.000Z",
    );
    const dayAfterFall = new Date("2026-11-02T18:00:00Z");
    expect(getStartOfDayInTimeZone(dayAfterFall, "America/New_York").toISOString()).toBe(
      "2026-11-02T05:00:00.000Z",
    );
  });
});

describe("v6.2.0 M1 SQLite integration: #3 indexes, #1 ownerTeacherId, #4 SetNull, #5 classroom delete", () => {
  let testPrisma: PrismaClient;
  let createSession: typeof import("@/lib/auth/session").createSession;
  let canTeacherAccessIeltsAttempt: typeof import("@/lib/grading/submission-visibility").canTeacherAccessIeltsAttempt;
  let teacherOwnedIeltsAttemptWhere: typeof import("@/lib/grading/submission-visibility").teacherOwnedIeltsAttemptWhere;
  let deleteClassroomWithCleanup: typeof import("@/lib/classrooms/delete-classroom").deleteClassroomWithCleanup;
  let startIeltsAttemptPost: typeof import("@/app/api/ielts/tests/[testId]/start/route").POST;
  let submitIeltsAttemptPost: typeof import("@/app/api/ielts/attempts/[attemptId]/submit/route").POST;
  let deleteAdminUser: typeof import("@/app/api/admin/users/[userId]/route").DELETE;
  let getClassroomRoute: typeof import("@/app/api/classrooms/[classroomId]/route").GET;
  let deleteClassroomRoute: typeof import("@/app/api/classrooms/[classroomId]/route").DELETE;

  beforeAll(async () => {
    applyAllMigrations(tmpDbPath);
    process.env.DATABASE_URL = tmpDbUrl;
    process.env.UPLOAD_DIR = path.join(tmpDir, "uploads");
    fs.mkdirSync(process.env.UPLOAD_DIR, { recursive: true });

    const adapter = new PrismaBetterSqlite3({ url: tmpDbUrl });
    testPrisma = new PrismaClient({ adapter });

    const g = globalThis as unknown as { prisma?: PrismaClient };
    g.prisma = testPrisma;

    const { ensureSqlitePragmas } = await import("@/lib/db");
    await ensureSqlitePragmas(testPrisma);

    ({ createSession } = await import("@/lib/auth/session"));
    ({ canTeacherAccessIeltsAttempt, teacherOwnedIeltsAttemptWhere } = await import(
      "@/lib/grading/submission-visibility"
    ));
    ({ deleteClassroomWithCleanup } = await import("@/lib/classrooms/delete-classroom"));
    ({ POST: startIeltsAttemptPost } = await import("@/app/api/ielts/tests/[testId]/start/route"));
    ({ POST: submitIeltsAttemptPost } = await import(
      "@/app/api/ielts/attempts/[attemptId]/submit/route"
    ));
    ({ DELETE: deleteAdminUser } = await import("@/app/api/admin/users/[userId]/route"));
    ({ GET: getClassroomRoute, DELETE: deleteClassroomRoute } = await import(
      "@/app/api/classrooms/[classroomId]/route"
    ));
  });

  afterAll(async () => {
    mockedSessionCookieValue = undefined;
    await testPrisma?.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("uses new #3 indexes in EXPLAIN QUERY PLAN and enforces partial unique ClassroomRequest index", async () => {
    const sqlite = new Database(tmpDbPath);
    try {
      const plans: Array<{ sql: string; expectedIndex: string }> = [
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "Notification" WHERE "userId" = 'u1' ORDER BY "createdAt" DESC`,
          expectedIndex: "Notification_userId_createdAt_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "ExerciseSubmission" WHERE "status" = 'GRADED' ORDER BY "gradedAt" DESC`,
          expectedIndex: "ExerciseSubmission_status_gradedAt_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "ExerciseSubmission" WHERE "studentId" = 's1' AND "status" = 'GRADED' ORDER BY "gradedAt" DESC`,
          expectedIndex: "ExerciseSubmission_studentId_status_gradedAt_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "IeltsAttempt" WHERE "status" = 'GRADED' ORDER BY "gradedAt" DESC`,
          expectedIndex: "IeltsAttempt_status_gradedAt_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "IeltsAttempt" WHERE "studentId" = 's1' ORDER BY "startedAt" DESC`,
          expectedIndex: "IeltsAttempt_studentId_startedAt_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "IeltsAttempt" WHERE "ownerTeacherId" = 't1'`,
          expectedIndex: "IeltsAttempt_ownerTeacherId_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "Classroom" WHERE "teacherId" = 't1' AND "isArchived" = 0 ORDER BY "createdAt" DESC`,
          expectedIndex: "Classroom_teacherId_isArchived_createdAt_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "AuthToken" WHERE "userId" = 'u1' AND "type" = 'EMAIL_VERIFY' ORDER BY "createdAt" DESC`,
          expectedIndex: "AuthToken_userId_type_createdAt_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "VocabReviewLog" WHERE "userId" = 'u1' AND "cardId" = 'c1' ORDER BY "reviewedAt" DESC`,
          expectedIndex: "VocabReviewLog_userId_cardId_reviewedAt_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "Assignment" WHERE "dueAt" IS NOT NULL ORDER BY "dueAt" ASC`,
          expectedIndex: "Assignment_dueAt_idx",
        },
        {
          sql: `EXPLAIN QUERY PLAN SELECT id FROM "VocabDeck" WHERE "visibility" = 'ALL' ORDER BY "updatedAt" DESC`,
          expectedIndex: "VocabDeck_visibility_updatedAt_idx",
        },
      ];

      for (const { sql, expectedIndex } of plans) {
        const rows = sqlite.prepare(sql).all() as Array<{ detail: string }>;
        const joined = rows.map((r) => r.detail).join(" | ");
        expect(joined).toContain(expectedIndex);
      }
    } finally {
      sqlite.close();
    }

    const teacher = await testPrisma.user.create({
      data: { email: "idx-teacher@test.local", name: "Idx Teacher", passwordHash: "h", role: "TEACHER" },
    });
    const student = await testPrisma.user.create({
      data: { email: "idx-student@test.local", name: "Idx Student", passwordHash: "h", role: "STUDENT" },
    });
    const cls = await testPrisma.classroom.create({
      data: { title: "Idx Class", teacherId: teacher.id, joinCode: "IDX001", isIeltsClass: true },
    });

    const firstPending = await testPrisma.classroomRequest.create({
      data: {
        studentId: student.id,
        toClassroomId: cls.id,
        kind: "IELTS_JOIN",
        status: "PENDING",
      },
    });
    await expect(
      testPrisma.classroomRequest.create({
        data: {
          studentId: student.id,
          toClassroomId: cls.id,
          kind: "IELTS_JOIN",
          status: "PENDING",
        },
      }),
    ).rejects.toThrow();

    // Non-PENDING rows for the same tuple are allowed
    await testPrisma.classroomRequest.update({
      where: { id: firstPending.id },
      data: { status: "REJECTED" },
    });
    await testPrisma.classroomRequest.create({
      data: {
        studentId: student.id,
        toClassroomId: cls.id,
        kind: "IELTS_JOIN",
        status: "REJECTED",
      },
    });
    const nextPending = await testPrisma.classroomRequest.create({
      data: {
        studentId: student.id,
        toClassroomId: cls.id,
        kind: "IELTS_JOIN",
        status: "PENDING",
      },
    });
    expect(nextPending.status).toBe("PENDING");
  });

  it("deduplicates pre-existing duplicate PENDING ClassroomRequests during v6.2.0 migration before adding unique index", () => {
    const dedupDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-v620-dedup-"));
    const dedupDbPath = path.join(dedupDir, "pre-v620.db");
    const sqlite = new Database(dedupDbPath);
    try {
      sqlite.pragma("foreign_keys = ON");
      const migrationsRoot = path.resolve(process.cwd(), "prisma", "migrations");
      const dirs = fs
        .readdirSync(migrationsRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort();
      const targetMigration = "20270102065011_v620_tier1_indexes_ownership_timezone";

      for (const dir of dirs) {
        if (dir === targetMigration) break;
        const sqlPath = path.join(migrationsRoot, dir, "migration.sql");
        if (fs.existsSync(sqlPath)) {
          sqlite.exec(fs.readFileSync(sqlPath, "utf8"));
        }
      }

      // Seed a teacher, student, classroom, and duplicate PENDING requests on pre-v6.2.0 schema
      sqlite.exec(`
        INSERT INTO "User" ("id", "email", "name", "passwordHash", "role", "createdAt", "updatedAt")
        VALUES
          ('t_dedup', 't-dedup@test.local', 'Teacher', 'h', 'TEACHER', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
          ('s_dedup', 's-dedup@test.local', 'Student', 'h', 'STUDENT', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
        INSERT INTO "Classroom" ("id", "title", "teacherId", "joinCode", "createdAt", "updatedAt")
        VALUES
          ('c_dedup_1', 'Class 1', 't_dedup', 'DEDUP1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
          ('c_dedup_2', 'Class 2', 't_dedup', 'DEDUP2', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
        INSERT INTO "ClassroomRequest" ("id", "studentId", "kind", "toClassroomId", "status", "createdAt")
        VALUES
          ('req_older', 's_dedup', 'IELTS_JOIN', 'c_dedup_1', 'PENDING', '2026-01-02T00:00:00.000Z'),
          ('req_tie_a', 's_dedup', 'IELTS_JOIN', 'c_dedup_1', 'PENDING', '2026-01-03T00:00:00.000Z'),
          ('req_tie_b', 's_dedup', 'IELTS_JOIN', 'c_dedup_1', 'PENDING', '2026-01-03T00:00:00.000Z'),
          ('req_rejected', 's_dedup', 'IELTS_JOIN', 'c_dedup_1', 'REJECTED', '2026-01-01T00:00:00.000Z'),
          ('req_other_cls', 's_dedup', 'IELTS_JOIN', 'c_dedup_2', 'PENDING', '2026-01-02T00:00:00.000Z');
      `);

      // Applying the v6.2.0 migration must succeed cleanly without unique constraint failure
      const targetSql = fs.readFileSync(
        path.join(migrationsRoot, targetMigration, "migration.sql"),
        "utf8",
      );
      expect(() => sqlite.exec(targetSql)).not.toThrow();

      const remaining = sqlite
        .prepare(`SELECT "id", "status" FROM "ClassroomRequest" ORDER BY "id" ASC`)
        .all() as Array<{ id: string; status: string }>;

      expect(remaining).toEqual([
        { id: "req_other_cls", status: "PENDING" },
        { id: "req_rejected", status: "REJECTED" },
        { id: "req_tie_b", status: "PENDING" },
      ]);

      // Subsequent duplicate PENDING insert must now be blocked by the partial unique index
      expect(() =>
        sqlite.exec(`
          INSERT INTO "ClassroomRequest" ("id", "studentId", "kind", "toClassroomId", "status", "createdAt")
          VALUES ('req_dup_after', 's_dedup', 'IELTS_JOIN', 'c_dedup_1', 'PENDING', '2026-01-04T00:00:00.000Z');
        `),
      ).toThrow();
    } finally {
      sqlite.close();
      fs.rmSync(dedupDir, { recursive: true, force: true });
    }
  });

  it("snapshots IeltsAttempt.ownerTeacherId at start and preserves ownership across assignment deletion and student reassignment (#1)", async () => {
    const teacherA = await testPrisma.user.create({
      data: { email: "own-ta@test.local", name: "Teacher A", passwordHash: "h", role: "TEACHER" },
    });
    const teacherB = await testPrisma.user.create({
      data: { email: "own-tb@test.local", name: "Teacher B", passwordHash: "h", role: "TEACHER" },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "own-s1@test.local",
        name: "Student Own",
        passwordHash: "h",
        role: "STUDENT",
        assignedTeacherId: teacherA.id,
        ieltsAccessEnabled: true,
      },
    });
    const classA = await testPrisma.classroom.create({
      data: { title: "IELTS A", teacherId: teacherA.id, joinCode: "OWNA01", isIeltsClass: true },
    });
    await testPrisma.classroomMember.create({
      data: { classroomId: classA.id, studentId: student.id },
    });

    const test = await testPrisma.ieltsTest.create({
      data: {
        authorId: teacherB.id,
        title: "Ownership Test",
        status: "PUBLISHED",
        audienceScope: "ALL",
        sections: {
          create: {
            skill: "WRITING",
            orderIndex: 0,
            durationSec: 3600,
            groups: {
              create: {
                orderIndex: 0,
                title: "Task 1",
                questions: {
                  create: {
                    orderIndex: 0,
                    type: "FREE_WRITING",
                    prompt: "Write an essay.",
                    points: 9,
                  },
                },
              },
            },
          },
        },
      },
    });
    const assignment = await testPrisma.ieltsAssignment.create({
      data: {
        classroomId: classA.id,
        testId: test.id,
        title: "Class A Assignment",
      },
    });

    const { token } = await createSession(student.id);
    mockedSessionCookieValue = token;

    const startRes = await startIeltsAttemptPost(
      new Request(`http://localhost/api/ielts/tests/${test.id}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "EXAM", assignmentId: assignment.id }),
      }),
      { params: Promise.resolve({ testId: test.id }) },
    );
    expect(startRes.status).toBe(201);
    const { attemptId } = (await startRes.json()) as { attemptId: string };

    const createdAttempt = await testPrisma.ieltsAttempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    expect(createdAttempt.ownerTeacherId).toBe(teacherA.id);

    // Delete the assignment AND move the student to teacherB
    await testPrisma.ieltsAssignment.delete({ where: { id: assignment.id } });
    await testPrisma.classroomMember.deleteMany({ where: { studentId: student.id } });
    await testPrisma.user.update({
      where: { id: student.id },
      data: { assignedTeacherId: teacherB.id },
    });

    const detachedAttempt = await testPrisma.ieltsAttempt.findUniqueOrThrow({
      where: { id: attemptId },
      include: {
        test: { select: { authorId: true } },
        assignment: { select: { classroom: { select: { teacherId: true } } } },
        student: {
          select: {
            role: true,
            assignedTeacherId: true,
            memberships: { select: { classroom: { select: { teacherId: true, isArchived: true } } } },
          },
        },
      },
    });
    expect(detachedAttempt.assignmentId).toBeNull();
    expect(detachedAttempt.ownerTeacherId).toBe(teacherA.id);
    expect(canTeacherAccessIeltsAttempt({ id: teacherA.id, role: "TEACHER" }, detachedAttempt)).toBe(true);
    expect(canTeacherAccessIeltsAttempt({ id: teacherB.id, role: "TEACHER" }, detachedAttempt)).toBe(false);

    const visibleToA = await testPrisma.ieltsAttempt.findMany({
      where: { id: attemptId, ...teacherOwnedIeltsAttemptWhere(teacherA.id) },
      select: { id: true },
    });
    const visibleToB = await testPrisma.ieltsAttempt.findMany({
      where: { id: attemptId, ...teacherOwnedIeltsAttemptWhere(teacherB.id) },
      select: { id: true },
    });
    expect(visibleToA.map((a) => a.id)).toEqual([attemptId]);
    expect(visibleToB).toEqual([]);

    // Submitting notifies original ownerTeacherA, not teacherB
    const submitRes = await submitIeltsAttemptPost(
      new Request(`http://localhost/api/ielts/attempts/${attemptId}/submit`, { method: "POST" }),
      { params: Promise.resolve({ attemptId }) },
    );
    expect(submitRes.status).toBe(200);

    const notifA = await testPrisma.notification.findMany({ where: { userId: teacherA.id } });
    const notifB = await testPrisma.notification.findMany({ where: { userId: teacherB.id } });
    expect(notifA).toHaveLength(1);
    expect(notifA[0]?.href).toBe(`/grading/ielts/${attemptId}`);
    expect(notifB).toHaveLength(0);
  });

  it("preserves StudentNote and AnnouncementComment with authorId = null when teacher is deleted (#4)", async () => {
    const admin = await testPrisma.user.create({
      data: { email: "setnull-admin@test.local", name: "Admin", passwordHash: "h", role: "ADMIN" },
    });
    const teacher = await testPrisma.user.create({
      data: { email: "setnull-teacher@test.local", name: "Departing Teacher", passwordHash: "h", role: "TEACHER" },
    });
    const student = await testPrisma.user.create({
      data: { email: "setnull-student@test.local", name: "Student", passwordHash: "h", role: "STUDENT" },
    });
    const cls = await testPrisma.classroom.create({
      data: { title: "SetNull Class", teacherId: teacher.id, joinCode: "SN0001" },
    });
    const ann = await testPrisma.announcement.create({
      data: { classroomId: cls.id, authorId: teacher.id, title: "Welcome", body: "Hello class" },
    });
    const comment = await testPrisma.announcementComment.create({
      data: { announcementId: ann.id, authorId: teacher.id, body: "Remember homework!" },
    });
    const note = await testPrisma.studentNote.create({
      data: { studentId: student.id, authorId: teacher.id, content: "Strong speaking fluency" },
    });

    const { token } = await createSession(admin.id);
    mockedSessionCookieValue = token;

    const delRes = await deleteAdminUser(
      new Request(`http://localhost/api/admin/users/${teacher.id}`, { method: "DELETE" }),
      { params: Promise.resolve({ userId: teacher.id }) },
    );
    expect(delRes.status).toBe(200);

    const preservedComment = await testPrisma.announcementComment.findUnique({
      where: { id: comment.id },
      include: { author: true },
    });
    const preservedNote = await testPrisma.studentNote.findUnique({
      where: { id: note.id },
      include: { author: true },
    });

    expect(preservedComment).not.toBeNull();
    expect(preservedComment?.authorId).toBeNull();
    expect(preservedComment?.author).toBeNull();
    expect(preservedComment?.body).toBe("Remember homework!");

    expect(preservedNote).not.toBeNull();
    expect(preservedNote?.authorId).toBeNull();
    expect(preservedNote?.author).toBeNull();
    expect(preservedNote?.content).toBe("Strong speaking fluency");
  });

  it("supports keep_private and delete classroom resource policies and returns resource counts (#5)", async () => {
    const teacher = await testPrisma.user.create({
      data: { email: "delcls-teacher@test.local", name: "Del Teacher", passwordHash: "h", role: "TEACHER" },
    });
    const student = await testPrisma.user.create({
      data: { email: "delcls-student@test.local", name: "Del Student", passwordHash: "h", role: "STUDENT" },
    });

    const createAsset = async (name: string) => {
      const storageKey = `documents/${name}`;
      const abs = path.join(process.env.UPLOAD_DIR!, storageKey);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, Buffer.from(`data:${name}`));
      const asset = await testPrisma.fileAsset.create({
        data: {
          uploaderId: teacher.id,
          category: "DOCUMENT",
          originalName: name,
          storageProvider: "LOCAL",
          storageKey,
          mimeType: "application/pdf",
          sizeBytes: 16,
        },
      });
      return { asset, abs };
    };

    // Case A: keep_private
    const clsKeep = await testPrisma.classroom.create({
      data: { title: "Keep Class", teacherId: teacher.id, joinCode: "KEEP01" },
    });
    await testPrisma.classroomMember.create({
      data: { classroomId: clsKeep.id, studentId: student.id },
    });
    const matKeepFile = await createAsset("keep-mat.pdf");
    const matKeep = await testPrisma.learningMaterial.create({
      data: {
        title: "Keep Material",
        kind: "DOCUMENT",
        visibility: "CLASSROOM",
        classroomId: clsKeep.id,
        uploaderId: teacher.id,
        fileAssetId: matKeepFile.asset.id,
      },
    });
    const deckKeep = await testPrisma.vocabDeck.create({
      data: {
        title: "Keep Deck",
        visibility: "CLASSROOM",
        classroomId: clsKeep.id,
        authorId: teacher.id,
      },
    });
    const exKeep = await testPrisma.exercise.create({
      data: {
        title: "Keep Ex",
        authorId: teacher.id,
        audienceScope: "CLASSROOM",
        audienceClassroomId: clsKeep.id,
      },
    });
    const testKeep = await testPrisma.ieltsTest.create({
      data: {
        title: "Keep Test",
        authorId: teacher.id,
        audienceScope: "CLASSROOM",
        audienceClassroomId: clsKeep.id,
      },
    });

    const { token } = await createSession(teacher.id);
    mockedSessionCookieValue = token;

    const getRes = await getClassroomRoute(
      new Request(`http://localhost/api/classrooms/${clsKeep.id}`),
      { params: Promise.resolve({ classroomId: clsKeep.id }) },
    );
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as {
      classroom: {
        _count: {
          members: number;
          materials: number;
          vocabDecks: number;
          audienceExercises: number;
          audienceIeltsTests: number;
        };
      };
    };
    expect(getData.classroom._count).toMatchObject({
      members: 1,
      materials: 1,
      vocabDecks: 1,
      audienceExercises: 1,
      audienceIeltsTests: 1,
    });

    const delKeepRes = await deleteClassroomRoute(
      new Request(`http://localhost/api/classrooms/${clsKeep.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resourcePolicy: "keep_private" }),
      }),
      { params: Promise.resolve({ classroomId: clsKeep.id }) },
    );
    expect(delKeepRes.status).toBe(200);

    expect(await testPrisma.classroom.findUnique({ where: { id: clsKeep.id } })).toBeNull();
    expect(await testPrisma.learningMaterial.findUnique({ where: { id: matKeep.id } })).toMatchObject({
      visibility: "PRIVATE",
      classroomId: null,
    });
    expect(await testPrisma.vocabDeck.findUnique({ where: { id: deckKeep.id } })).toMatchObject({
      visibility: "PRIVATE",
      classroomId: null,
    });
    expect(await testPrisma.exercise.findUnique({ where: { id: exKeep.id } })).toMatchObject({
      audienceScope: "PRIVATE",
      audienceClassroomId: null,
    });
    expect(await testPrisma.ieltsTest.findUnique({ where: { id: testKeep.id } })).toMatchObject({
      audienceScope: "PRIVATE",
      audienceClassroomId: null,
    });
    expect(fs.existsSync(matKeepFile.abs)).toBe(true);

    // Case B: delete permanently
    const clsDel = await testPrisma.classroom.create({
      data: { title: "Delete Class", teacherId: teacher.id, joinCode: "DELC01" },
    });
    const matDelFile = await createAsset("del-mat.pdf");
    const exDelFile = await createAsset("del-ex.pdf");
    const testDelFile = await createAsset("del-test.pdf");

    const matDel = await testPrisma.learningMaterial.create({
      data: {
        title: "Del Material",
        kind: "DOCUMENT",
        visibility: "CLASSROOM",
        classroomId: clsDel.id,
        uploaderId: teacher.id,
        fileAssetId: matDelFile.asset.id,
      },
    });
    const deckDel = await testPrisma.vocabDeck.create({
      data: {
        title: "Del Deck",
        visibility: "CLASSROOM",
        classroomId: clsDel.id,
        authorId: teacher.id,
      },
    });
    const exDel = await testPrisma.exercise.create({
      data: {
        title: "Del Ex",
        authorId: teacher.id,
        audienceScope: "CLASSROOM",
        audienceClassroomId: clsDel.id,
        isWorksheet: true,
        worksheetFileId: exDelFile.asset.id,
      },
    });
    const testDel = await testPrisma.ieltsTest.create({
      data: {
        title: "Del Test",
        authorId: teacher.id,
        audienceScope: "CLASSROOM",
        audienceClassroomId: clsDel.id,
        sections: {
          create: {
            skill: "LISTENING",
            orderIndex: 0,
            durationSec: 1800,
            audioFileId: testDelFile.asset.id,
          },
        },
      },
    });

    await deleteClassroomWithCleanup(clsDel.id, { resourcePolicy: "delete" });

    expect(await testPrisma.classroom.findUnique({ where: { id: clsDel.id } })).toBeNull();
    expect(await testPrisma.learningMaterial.findUnique({ where: { id: matDel.id } })).toBeNull();
    expect(await testPrisma.vocabDeck.findUnique({ where: { id: deckDel.id } })).toBeNull();
    expect(await testPrisma.exercise.findUnique({ where: { id: exDel.id } })).toBeNull();
    expect(await testPrisma.ieltsTest.findUnique({ where: { id: testDel.id } })).toBeNull();

    expect(await testPrisma.fileAsset.findUnique({ where: { id: matDelFile.asset.id } })).toBeNull();
    expect(await testPrisma.fileAsset.findUnique({ where: { id: exDelFile.asset.id } })).toBeNull();
    expect(await testPrisma.fileAsset.findUnique({ where: { id: testDelFile.asset.id } })).toBeNull();
    expect(fs.existsSync(matDelFile.abs)).toBe(false);
    expect(fs.existsSync(exDelFile.abs)).toBe(false);
    expect(fs.existsSync(testDelFile.abs)).toBe(false);
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";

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

// Isolated temporary SQLite DB for route-handler integration tests (never touches data/vibelms.db).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-class-join-"));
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
      const sql = fs.readFileSync(sqlPath, "utf8");
      sqlite.exec(sql);
    }
  }
  sqlite.close();
}

function makeJsonPost(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("API integration: /api/classrooms/join and /api/classrooms/requests/[requestId]", () => {
  let testPrisma: PrismaClient;
  let createSession: typeof import("@/lib/auth/session").createSession;
  let resetRateLimitBuckets: typeof import("@/lib/security/rate-limit").resetRateLimitBuckets;
  let joinHandler: typeof import("@/app/api/classrooms/join/route").POST;
  let reviewRequestHandler: typeof import("@/app/api/classrooms/requests/[requestId]/route").POST;
  let cancelRequestHandler: typeof import("@/app/api/classrooms/requests/[requestId]/route").DELETE;

  const sessionTokenCache = new Map<string, string>();

  async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    let token = sessionTokenCache.get(userId);
    if (!token) {
      const created = await createSession(userId);
      token = created.token;
      sessionTokenCache.set(userId, token);
    }
    const prev = mockedSessionCookieValue;
    mockedSessionCookieValue = token;
    try {
      return await fn();
    } finally {
      mockedSessionCookieValue = prev;
    }
  }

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
    ({ resetRateLimitBuckets } = await import("@/lib/security/rate-limit"));
    ({ POST: joinHandler } = await import("@/app/api/classrooms/join/route"));
    ({ POST: reviewRequestHandler, DELETE: cancelRequestHandler } = await import(
      "@/app/api/classrooms/requests/[requestId]/route"
    ));
  });

  beforeEach(() => {
    resetRateLimitBuckets();
    mockedSessionCookieValue = undefined;
  });

  afterAll(async () => {
    mockedSessionCookieValue = undefined;
    await testPrisma?.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("joins unassigned student via teacher 1-on-1 code and blocks 1-on-1 teacher-hopping with 409", async () => {
    const teacherA = await testPrisma.user.create({
      data: {
        email: "teacher-1on1-a@test.local",
        name: "Teacher Alpha",
        passwordHash: "hash",
        role: "TEACHER",
        teacherCode: "TCH-AAA111",
      },
    });
    const teacherB = await testPrisma.user.create({
      data: {
        email: "teacher-1on1-b@test.local",
        name: "Teacher Beta",
        passwordHash: "hash",
        role: "TEACHER",
        teacherCode: "TCH-BBB222",
      },
    });
    const teacherBClass = await testPrisma.classroom.create({
      data: {
        title: "Beta Communication",
        teacherId: teacherB.id,
        joinCode: "BETACM1",
        isIeltsClass: false,
      },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "student-1on1@test.local",
        name: "Solo Student",
        passwordHash: "hash",
        role: "STUDENT",
      },
    });

    // Lowercase input verifies schema normalization; connects directly to Teacher Alpha
    const firstJoin = await asUser(student.id, () =>
      joinHandler(makeJsonPost("http://localhost/api/classrooms/join", { joinCode: " tch-aaa111 " })),
    );
    expect(firstJoin.status).toBe(201);
    const firstBody = (await firstJoin.json()) as {
      kind: string;
      teacher: { id: string; name: string };
      alreadyAssigned: boolean;
    };
    expect(firstBody).toEqual({
      kind: "TEACHER_1ON1",
      teacher: { id: teacherA.id, name: teacherA.name },
      alreadyAssigned: false,
    });

    const updatedStudent = await testPrisma.user.findUnique({
      where: { id: student.id },
      select: { assignedTeacherId: true },
    });
    expect(updatedStudent?.assignedTeacherId).toBe(teacherA.id);

    const teacherNotifs = await testPrisma.notification.findMany({
      where: { userId: teacherA.id, type: "STUDENT_ASSIGNED" },
    });
    expect(teacherNotifs).toHaveLength(1);

    // Repeating same teacher code is idempotent (200 alreadyAssigned)
    const repeatJoin = await asUser(student.id, () =>
      joinHandler(makeJsonPost("http://localhost/api/classrooms/join", { joinCode: "TCH-AAA111" })),
    );
    expect(repeatJoin.status).toBe(200);
    const repeatBody = (await repeatJoin.json()) as { alreadyAssigned: boolean };
    expect(repeatBody.alreadyAssigned).toBe(true);

    // Attempting to hop to another teacher's 1-on-1 code is blocked (409)
    const hopTeacherRes = await asUser(student.id, () =>
      joinHandler(makeJsonPost("http://localhost/api/classrooms/join", { joinCode: "TCH-BBB222" })),
    );
    expect(hopTeacherRes.status).toBe(409);
    const hopTeacherBody = (await hopTeacherRes.json()) as { code: string; error: string };
    expect(hopTeacherBody.code).toBe("ALREADY_ASSIGNED_OTHER_TEACHER");

    // Attempting to hop to another teacher's classroom is also blocked (409)
    const hopClassRes = await asUser(student.id, () =>
      joinHandler(
        makeJsonPost("http://localhost/api/classrooms/join", { joinCode: teacherBClass.joinCode }),
      ),
    );
    expect(hopClassRes.status).toBe(409);
    const hopClassBody = (await hopClassRes.json()) as { code: string };
    expect(hopClassBody.code).toBe("ALREADY_ASSIGNED_OTHER_TEACHER");

    // Assignment remains strictly with Teacher Alpha
    const stillAlpha = await testPrisma.user.findUnique({
      where: { id: student.id },
      select: { assignedTeacherId: true },
    });
    expect(stillAlpha?.assignedTeacherId).toBe(teacherA.id);
  });

  it("enrolls an unassigned student directly when joining a non-IELTS (Communication) classroom", async () => {
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-comm@test.local",
        name: "Comm Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const commClass = await testPrisma.classroom.create({
      data: {
        title: "Everyday Communication B1",
        teacherId: teacher.id,
        joinCode: "COMM101",
        isIeltsClass: false,
      },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "student-comm@test.local",
        name: "Comm Student",
        passwordHash: "hash",
        role: "STUDENT",
      },
    });

    const res = await asUser(student.id, () =>
      joinHandler(makeJsonPost("http://localhost/api/classrooms/join", { joinCode: "COMM101" })),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      classroom: { id: string; title: string; isIeltsClass: boolean };
      alreadyMember: boolean;
    };
    expect(body.alreadyMember).toBe(false);
    expect(body.classroom.id).toBe(commClass.id);
    expect(body.classroom.isIeltsClass).toBe(false);

    const membership = await testPrisma.classroomMember.findUnique({
      where: { classroomId_studentId: { classroomId: commClass.id, studentId: student.id } },
    });
    expect(membership).not.toBeNull();

    const updatedStudent = await testPrisma.user.findUnique({
      where: { id: student.id },
      select: { assignedTeacherId: true },
    });
    expect(updatedStudent?.assignedTeacherId).toBe(teacher.id);

    const pendingRequests = await testPrisma.classroomRequest.findMany({
      where: { studentId: student.id },
    });
    expect(pendingRequests).toHaveLength(0);

    // Re-joining same class reports alreadyMember: true (200)
    const repeatRes = await asUser(student.id, () =>
      joinHandler(makeJsonPost("http://localhost/api/classrooms/join", { joinCode: "COMM101" })),
    );
    expect(repeatRes.status).toBe(200);
    expect(((await repeatRes.json()) as { alreadyMember: boolean }).alreadyMember).toBe(true);
  });

  it("creates strictly 1 PENDING IELTS_JOIN ClassroomRequest on concurrent double-click join", async () => {
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-ielts-dbl@test.local",
        name: "IELTS Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const ieltsClass = await testPrisma.classroom.create({
      data: {
        title: "IELTS Intensive 7.5",
        teacherId: teacher.id,
        joinCode: "IELTS75",
        isIeltsClass: true,
      },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "student-ielts-dbl@test.local",
        name: "Double Click Student",
        passwordHash: "hash",
        role: "STUDENT",
      },
    });

    const [res1, res2] = await asUser(student.id, () =>
      Promise.all([
        joinHandler(
          makeJsonPost("http://localhost/api/classrooms/join", {
            joinCode: "IELTS75",
            note: "Ready for IELTS",
          }),
        ),
        joinHandler(
          makeJsonPost("http://localhost/api/classrooms/join", {
            joinCode: "IELTS75",
            note: "Ready for IELTS",
          }),
        ),
      ]),
    );

    expect(res1.status).toBe(202);
    expect(res2.status).toBe(202);

    const body1 = (await res1.json()) as {
      pendingApproval: boolean;
      alreadyPending?: boolean;
      kind: string;
      request: { id: string; kind: string; status: string };
    };
    const body2 = (await res2.json()) as {
      pendingApproval: boolean;
      alreadyPending?: boolean;
      kind: string;
      request: { id: string; kind: string; status: string };
    };

    expect(body1.pendingApproval).toBe(true);
    expect(body2.pendingApproval).toBe(true);
    expect(body1.kind).toBe("IELTS_JOIN");
    expect(body2.kind).toBe("IELTS_JOIN");
    expect(body1.request.id).toBe(body2.request.id);
    expect([Boolean(body1.alreadyPending), Boolean(body2.alreadyPending)].sort()).toEqual([
      false,
      true,
    ]);

    const rows = await testPrisma.classroomRequest.findMany({
      where: {
        studentId: student.id,
        toClassroomId: ieltsClass.id,
        kind: "IELTS_JOIN",
        status: "PENDING",
      },
    });
    expect(rows).toHaveLength(1);

    // Student must not be enrolled until approved
    const membership = await testPrisma.classroomMember.findUnique({
      where: { classroomId_studentId: { classroomId: ieltsClass.id, studentId: student.id } },
    });
    expect(membership).toBeNull();

    // Only one teacher notification should have been emitted
    const notifications = await testPrisma.notification.findMany({
      where: { userId: teacher.id, type: "CLASS_REQUEST" },
    });
    expect(notifications).toHaveLength(1);
  });

  it("enforces review RBAC on POST /api/classrooms/requests/[requestId]: own teacher approves IELTS_JOIN (200), unrelated teacher gets 403", async () => {
    const ownerTeacher = await testPrisma.user.create({
      data: {
        email: "owner-teacher-req@test.local",
        name: "Owner Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const unrelatedTeacher = await testPrisma.user.create({
      data: {
        email: "other-teacher-req@test.local",
        name: "Other Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const ieltsClass = await testPrisma.classroom.create({
      data: {
        title: "IELTS Band 7",
        teacherId: ownerTeacher.id,
        joinCode: "IELTS70A",
        isIeltsClass: true,
      },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "student-ielts-approve@test.local",
        name: "Applicant Student",
        passwordHash: "hash",
        role: "STUDENT",
      },
    });

    const reqRow = await testPrisma.classroomRequest.create({
      data: {
        studentId: student.id,
        kind: "IELTS_JOIN",
        toClassroomId: ieltsClass.id,
        status: "PENDING",
      },
    });

    // Unrelated teacher gets 403
    const forbiddenRes = await asUser(unrelatedTeacher.id, () =>
      reviewRequestHandler(
        makeJsonPost(`http://localhost/api/classrooms/requests/${reqRow.id}`, {
          action: "APPROVE",
        }),
        { params: Promise.resolve({ requestId: reqRow.id }) },
      ),
    );
    expect(forbiddenRes.status).toBe(403);

    const stillPending = await testPrisma.classroomRequest.findUnique({
      where: { id: reqRow.id },
      select: { status: true },
    });
    expect(stillPending?.status).toBe("PENDING");

    // Classroom's own teacher approves (200)
    const approveRes = await asUser(ownerTeacher.id, () =>
      reviewRequestHandler(
        makeJsonPost(`http://localhost/api/classrooms/requests/${reqRow.id}`, {
          action: "APPROVE",
        }),
        { params: Promise.resolve({ requestId: reqRow.id }) },
      ),
    );
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as {
      request: { id: string; status: string };
    };
    expect(approveBody).toEqual({ request: { id: reqRow.id, status: "APPROVED" } });

    const approvedRow = await testPrisma.classroomRequest.findUnique({
      where: { id: reqRow.id },
      select: { status: true, reviewedById: true, reviewedAt: true },
    });
    expect(approvedRow?.status).toBe("APPROVED");
    expect(approvedRow?.reviewedById).toBe(ownerTeacher.id);
    expect(approvedRow?.reviewedAt).not.toBeNull();

    const membership = await testPrisma.classroomMember.findUnique({
      where: { classroomId_studentId: { classroomId: ieltsClass.id, studentId: student.id } },
    });
    expect(membership).not.toBeNull();

    const enrolledStudent = await testPrisma.user.findUnique({
      where: { id: student.id },
      select: { assignedTeacherId: true },
    });
    expect(enrolledStudent?.assignedTeacherId).toBe(ownerTeacher.id);
  });

  it("forbids teachers from approving CLASS_SWITCH (403, Admin-only) and allows Admin approval", async () => {
    const admin = await testPrisma.user.create({
      data: {
        email: "admin-switch@test.local",
        name: "Admin Reviewer",
        passwordHash: "hash",
        role: "ADMIN",
      },
    });
    const teacherFrom = await testPrisma.user.create({
      data: {
        email: "teacher-from-switch@test.local",
        name: "Teacher From",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const teacherTo = await testPrisma.user.create({
      data: {
        email: "teacher-to-switch@test.local",
        name: "Teacher To",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const fromClass = await testPrisma.classroom.create({
      data: {
        title: "Starter Class",
        teacherId: teacherFrom.id,
        joinCode: "SWFROM1",
        isIeltsClass: false,
      },
    });
    const toClass = await testPrisma.classroom.create({
      data: {
        title: "Target IELTS Class",
        teacherId: teacherTo.id,
        joinCode: "SWTO002",
        isIeltsClass: true,
      },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "student-switch@test.local",
        name: "Switching Student",
        passwordHash: "hash",
        role: "STUDENT",
        assignedTeacherId: teacherFrom.id,
      },
    });
    await testPrisma.classroomMember.create({
      data: { classroomId: fromClass.id, studentId: student.id },
    });

    // Enrolled student requesting another class creates a CLASS_SWITCH request
    const joinRes = await asUser(student.id, () =>
      joinHandler(makeJsonPost("http://localhost/api/classrooms/join", { joinCode: "SWTO002" })),
    );
    expect(joinRes.status).toBe(202);
    const joinBody = (await joinRes.json()) as {
      kind: string;
      request: { id: string };
    };
    expect(joinBody.kind).toBe("CLASS_SWITCH");
    const switchReqId = joinBody.request.id;

    // Neither destination teacher nor source teacher can approve CLASS_SWITCH
    const toTeacherRes = await asUser(teacherTo.id, () =>
      reviewRequestHandler(
        makeJsonPost(`http://localhost/api/classrooms/requests/${switchReqId}`, {
          action: "APPROVE",
        }),
        { params: Promise.resolve({ requestId: switchReqId }) },
      ),
    );
    expect(toTeacherRes.status).toBe(403);

    const fromTeacherRes = await asUser(teacherFrom.id, () =>
      reviewRequestHandler(
        makeJsonPost(`http://localhost/api/classrooms/requests/${switchReqId}`, {
          action: "APPROVE",
        }),
        { params: Promise.resolve({ requestId: switchReqId }) },
      ),
    );
    expect(fromTeacherRes.status).toBe(403);

    // Admin approves successfully and moves student to destination class
    const adminRes = await asUser(admin.id, () =>
      reviewRequestHandler(
        makeJsonPost(`http://localhost/api/classrooms/requests/${switchReqId}`, {
          action: "APPROVE",
        }),
        { params: Promise.resolve({ requestId: switchReqId }) },
      ),
    );
    expect(adminRes.status).toBe(200);

    const activeMemberships = await testPrisma.classroomMember.findMany({
      where: { studentId: student.id },
      select: { classroomId: true },
    });
    expect(activeMemberships).toEqual([{ classroomId: toClass.id }]);

    const updatedStudent = await testPrisma.user.findUnique({
      where: { id: student.id },
      select: { assignedTeacherId: true },
    });
    expect(updatedStudent?.assignedTeacherId).toBe(teacherTo.id);
  });

  it("handles concurrent double-approve atomically: exactly 1 succeeds (200) and the other returns 409", async () => {
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-dbl-approve@test.local",
        name: "Concurrent Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const ieltsClass = await testPrisma.classroom.create({
      data: {
        title: "IELTS Concurrent Class",
        teacherId: teacher.id,
        joinCode: "CONC800",
        isIeltsClass: true,
      },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "student-dbl-approve@test.local",
        name: "Concurrent Student",
        passwordHash: "hash",
        role: "STUDENT",
      },
    });
    const reqRow = await testPrisma.classroomRequest.create({
      data: {
        studentId: student.id,
        kind: "IELTS_JOIN",
        toClassroomId: ieltsClass.id,
        status: "PENDING",
      },
    });

    const [res1, res2] = await asUser(teacher.id, () =>
      Promise.all([
        reviewRequestHandler(
          makeJsonPost(`http://localhost/api/classrooms/requests/${reqRow.id}`, {
            action: "APPROVE",
          }),
          { params: Promise.resolve({ requestId: reqRow.id }) },
        ),
        reviewRequestHandler(
          makeJsonPost(`http://localhost/api/classrooms/requests/${reqRow.id}`, {
            action: "APPROVE",
          }),
          { params: Promise.resolve({ requestId: reqRow.id }) },
        ),
      ]),
    );

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const finalReq = await testPrisma.classroomRequest.findUnique({
      where: { id: reqRow.id },
      select: { status: true },
    });
    expect(finalReq?.status).toBe("APPROVED");

    const memberships = await testPrisma.classroomMember.findMany({
      where: { classroomId: ieltsClass.id, studentId: student.id },
    });
    expect(memberships).toHaveLength(1);

    const studentNotifs = await testPrisma.notification.findMany({
      where: { userId: student.id, type: "CLASS_REQUEST_RESULT" },
    });
    expect(studentNotifs).toHaveLength(1);
  });

  it("rejects seeded ClassroomRequest with unsupported kind with 400", async () => {
    const admin = await testPrisma.user.create({
      data: {
        email: "admin-badkind@test.local",
        name: "Admin BadKind",
        passwordHash: "hash",
        role: "ADMIN",
      },
    });
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-badkind@test.local",
        name: "Teacher BadKind",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const cls = await testPrisma.classroom.create({
      data: {
        title: "Bad Kind Class",
        teacherId: teacher.id,
        joinCode: "BADKND1",
        isIeltsClass: true,
      },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "student-badkind@test.local",
        name: "Student BadKind",
        passwordHash: "hash",
        role: "STUDENT",
      },
    });
    const badReq = await testPrisma.classroomRequest.create({
      data: {
        studentId: student.id,
        kind: "LEGACY_UNKNOWN_KIND",
        toClassroomId: cls.id,
        status: "PENDING",
      },
    });

    const teacherRes = await asUser(teacher.id, () =>
      reviewRequestHandler(
        makeJsonPost(`http://localhost/api/classrooms/requests/${badReq.id}`, {
          action: "APPROVE",
        }),
        { params: Promise.resolve({ requestId: badReq.id }) },
      ),
    );
    expect(teacherRes.status).toBe(400);
    const teacherBody = (await teacherRes.json()) as { error: string };
    expect(teacherBody.error).toMatch(/unsupported request type/i);

    const adminRes = await asUser(admin.id, () =>
      reviewRequestHandler(
        makeJsonPost(`http://localhost/api/classrooms/requests/${badReq.id}`, {
          action: "APPROVE",
        }),
        { params: Promise.resolve({ requestId: badReq.id }) },
      ),
    );
    expect(adminRes.status).toBe(400);

    const untouched = await testPrisma.classroomRequest.findUnique({
      where: { id: badReq.id },
      select: { status: true },
    });
    expect(untouched?.status).toBe("PENDING");
  });

  it("allows student to cancel own pending request via DELETE and blocks other students with 403", async () => {
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-cancel@test.local",
        name: "Cancel Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const ieltsClass = await testPrisma.classroom.create({
      data: {
        title: "IELTS Cancel Test",
        teacherId: teacher.id,
        joinCode: "CNCL001",
        isIeltsClass: true,
      },
    });
    const ownerStudent = await testPrisma.user.create({
      data: {
        email: "student-cancel-owner@test.local",
        name: "Owner Student",
        passwordHash: "hash",
        role: "STUDENT",
      },
    });
    const otherStudent = await testPrisma.user.create({
      data: {
        email: "student-cancel-other@test.local",
        name: "Other Student",
        passwordHash: "hash",
        role: "STUDENT",
      },
    });

    const reqRow = await testPrisma.classroomRequest.create({
      data: {
        studentId: ownerStudent.id,
        kind: "IELTS_JOIN",
        toClassroomId: ieltsClass.id,
        status: "PENDING",
      },
    });

    // Another student cannot cancel someone else's pending request
    const otherRes = await asUser(otherStudent.id, () =>
      cancelRequestHandler(
        new Request(`http://localhost/api/classrooms/requests/${reqRow.id}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ requestId: reqRow.id }) },
      ),
    );
    expect(otherRes.status).toBe(403);

    const stillExists = await testPrisma.classroomRequest.findUnique({
      where: { id: reqRow.id },
    });
    expect(stillExists).not.toBeNull();

    // Owner student cancels own pending request successfully
    const ownerRes = await asUser(ownerStudent.id, () =>
      cancelRequestHandler(
        new Request(`http://localhost/api/classrooms/requests/${reqRow.id}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ requestId: reqRow.id }) },
      ),
    );
    expect(ownerRes.status).toBe(200);
    expect(await ownerRes.json()).toEqual({ ok: true });

    const deleted = await testPrisma.classroomRequest.findUnique({
      where: { id: reqRow.id },
    });
    expect(deleted).toBeNull();
  });
});

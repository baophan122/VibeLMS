import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { AuthError } from "@/lib/auth/guards";
import {
  assignStudentPlacement,
  pruneConflictingMembersAndSyncOnUnarchive,
  removeStudentFromClassroom,
  syncClassroomTeacherReassignment,
} from "@/lib/classrooms/placement";

vi.mock("server-only", () => ({}));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-placement-"));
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

describe("Isolated SQLite: classroom placement & teacher-ownership invariants", () => {
  let testPrisma: PrismaClient;
  let seq = 0;

  const nextKey = (prefix: string) => `${prefix}-${++seq}`;

  async function createUser(
    role: "ADMIN" | "TEACHER" | "STUDENT",
    assignedTeacherId?: string | null,
  ) {
    const key = nextKey(role.toLowerCase());
    return testPrisma.user.create({
      data: {
        email: `${key}@placement.local`,
        name: `User ${key}`,
        passwordHash: "hash",
        role,
        assignedTeacherId: assignedTeacherId ?? null,
      },
    });
  }

  async function createClassroom(
    teacherId: string,
    opts: { isArchived?: boolean; isIeltsClass?: boolean } = {},
  ) {
    const key = nextKey("cls");
    return testPrisma.classroom.create({
      data: {
        teacherId,
        title: `Class ${key}`,
        joinCode: `JC-${seq.toString().padStart(4, "0")}`,
        isArchived: opts.isArchived ?? false,
        isIeltsClass: opts.isIeltsClass ?? false,
      },
    });
  }

  beforeAll(async () => {
    applyAllMigrations(tmpDbPath);
    const adapter = new PrismaBetterSqlite3({ url: tmpDbUrl });
    testPrisma = new PrismaClient({ adapter });
  });

  afterAll(async () => {
    await testPrisma?.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("assignStudentPlacement", () => {
    it("places an unassigned student into an active classroom, syncs assignedTeacherId, and auto-closes pending requests", async () => {
      const admin = await createUser("ADMIN");
      const teacherA = await createUser("TEACHER");
      const student = await createUser("STUDENT");
      const classA = await createClassroom(teacherA.id, { isIeltsClass: true });
      const classOther = await createClassroom(teacherA.id, { isIeltsClass: true });

      const keepReq = await testPrisma.classroomRequest.create({
        data: {
          studentId: student.id,
          kind: "IELTS_JOIN",
          toClassroomId: classA.id,
          status: "PENDING",
        },
      });
      const siblingReq = await testPrisma.classroomRequest.create({
        data: {
          studentId: student.id,
          kind: "IELTS_JOIN",
          toClassroomId: classOther.id,
          status: "PENDING",
        },
      });

      const result = await testPrisma.$transaction((tx) =>
        assignStudentPlacement(tx, {
          studentId: student.id,
          classroomId: classA.id,
          actorId: admin.id,
          excludeRequestId: keepReq.id,
          cancelPendingKind: "IELTS_JOIN",
        }),
      );

      expect(result).toEqual({ teacherId: teacherA.id });

      const memberships = await testPrisma.classroomMember.findMany({
        where: { studentId: student.id },
      });
      expect(memberships.map((m) => m.classroomId)).toEqual([classA.id]);

      const updatedStudent = await testPrisma.user.findUniqueOrThrow({
        where: { id: student.id },
        select: { assignedTeacherId: true },
      });
      expect(updatedStudent.assignedTeacherId).toBe(teacherA.id);

      // Excluded request remains PENDING; sibling request is REJECTED with reviewer metadata
      const [kept, closed] = await Promise.all([
        testPrisma.classroomRequest.findUniqueOrThrow({ where: { id: keepReq.id } }),
        testPrisma.classroomRequest.findUniqueOrThrow({ where: { id: siblingReq.id } }),
      ]);
      expect(kept.status).toBe("PENDING");
      expect(closed.status).toBe("REJECTED");
      expect(closed.reviewedById).toBe(admin.id);
      expect(closed.reviewedAt).not.toBeNull();
    });

    it("enforces the single-active-classroom invariant when replaceExistingClassroom is false", async () => {
      const teacherA = await createUser("TEACHER");
      const teacherB = await createUser("TEACHER");
      const student = await createUser("STUDENT");
      const classA = await createClassroom(teacherA.id);
      const classB = await createClassroom(teacherB.id);

      await testPrisma.$transaction((tx) =>
        assignStudentPlacement(tx, {
          studentId: student.id,
          classroomId: classA.id,
        }),
      );

      await expect(
        testPrisma.$transaction((tx) =>
          assignStudentPlacement(tx, {
            studentId: student.id,
            classroomId: classB.id,
            replaceExistingClassroom: false,
          }),
        ),
      ).rejects.toSatisfy((err: unknown) => {
        return (
          err instanceof AuthError &&
          err.status === 409 &&
          err.code === "ALREADY_IN_CLASSROOM"
        );
      });

      // Transaction rolled back cleanly: student stays in classA with teacherA
      const memberships = await testPrisma.classroomMember.findMany({
        where: { studentId: student.id },
      });
      expect(memberships.map((m) => m.classroomId)).toEqual([classA.id]);
      const refreshed = await testPrisma.user.findUniqueOrThrow({
        where: { id: student.id },
      });
      expect(refreshed.assignedTeacherId).toBe(teacherA.id);
    });

    it("switches classes cleanly when replaceExistingClassroom is true while preserving archived history", async () => {
      const teacherA = await createUser("TEACHER");
      const teacherB = await createUser("TEACHER");
      const student = await createUser("STUDENT");
      const archivedClass = await createClassroom(teacherA.id, { isArchived: true });
      const classA = await createClassroom(teacherA.id);
      const classB = await createClassroom(teacherB.id);

      await testPrisma.classroomMember.create({
        data: { classroomId: archivedClass.id, studentId: student.id },
      });
      await testPrisma.$transaction((tx) =>
        assignStudentPlacement(tx, {
          studentId: student.id,
          classroomId: classA.id,
        }),
      );

      const res = await testPrisma.$transaction((tx) =>
        assignStudentPlacement(tx, {
          studentId: student.id,
          classroomId: classB.id,
          replaceExistingClassroom: true,
        }),
      );

      expect(res).toEqual({ teacherId: teacherB.id });

      const memberships = await testPrisma.classroomMember.findMany({
        where: { studentId: student.id },
        select: { classroomId: true },
      });
      expect(new Set(memberships.map((m) => m.classroomId))).toEqual(
        new Set([archivedClass.id, classB.id]),
      );

      const refreshed = await testPrisma.user.findUniqueOrThrow({
        where: { id: student.id },
      });
      expect(refreshed.assignedTeacherId).toBe(teacherB.id);
    });

    it("rejects placing a student into an archived or nonexistent classroom", async () => {
      const teacher = await createUser("TEACHER");
      const student = await createUser("STUDENT");
      const archived = await createClassroom(teacher.id, { isArchived: true });

      await expect(
        testPrisma.$transaction((tx) =>
          assignStudentPlacement(tx, {
            studentId: student.id,
            classroomId: archived.id,
          }),
        ),
      ).rejects.toSatisfy(
        (err: unknown) =>
          err instanceof AuthError &&
          err.status === 400 &&
          err.code === "CLASSROOM_ARCHIVED",
      );

      await expect(
        testPrisma.$transaction((tx) =>
          assignStudentPlacement(tx, {
            studentId: student.id,
            classroomId: "nonexistent-classroom-id",
          }),
        ),
      ).rejects.toSatisfy(
        (err: unknown) =>
          err instanceof AuthError &&
          err.status === 400 &&
          err.code === "CLASSROOM_ARCHIVED",
      );
    });

    it("supports 1-on-1 direct placement (classroomId: null), clearing active classes when replaceExistingClassroom is true", async () => {
      const teacherA = await createUser("TEACHER");
      const teacherB = await createUser("TEACHER");
      const student = await createUser("STUDENT");
      const classA = await createClassroom(teacherA.id);
      const classTarget = await createClassroom(teacherB.id);

      await testPrisma.$transaction((tx) =>
        assignStudentPlacement(tx, {
          studentId: student.id,
          classroomId: classA.id,
        }),
      );
      const pendingSwitch = await testPrisma.classroomRequest.create({
        data: {
          studentId: student.id,
          kind: "CLASS_SWITCH",
          fromClassroomId: classA.id,
          toClassroomId: classTarget.id,
          status: "PENDING",
        },
      });

      const res = await testPrisma.$transaction((tx) =>
        assignStudentPlacement(tx, {
          studentId: student.id,
          classroomId: null,
          assignedTeacherId: teacherB.id,
          replaceExistingClassroom: true,
          cancelPendingRequests: true,
          actorId: teacherB.id,
        }),
      );

      expect(res).toEqual({ teacherId: teacherB.id });

      const activeMemberships = await testPrisma.classroomMember.findMany({
        where: { studentId: student.id, classroom: { isArchived: false } },
      });
      expect(activeMemberships).toHaveLength(0);

      const refreshed = await testPrisma.user.findUniqueOrThrow({
        where: { id: student.id },
      });
      expect(refreshed.assignedTeacherId).toBe(teacherB.id);

      const reqAfter = await testPrisma.classroomRequest.findUniqueOrThrow({
        where: { id: pendingSwitch.id },
      });
      expect(reqAfter.status).toBe("REJECTED");
    });
  });

  describe("removeStudentFromClassroom", () => {
    it("removes membership and clears assignedTeacherId when it matches the classroom teacher", async () => {
      const teacher = await createUser("TEACHER");
      const student = await createUser("STUDENT");
      const cls = await createClassroom(teacher.id);

      await testPrisma.$transaction((tx) =>
        assignStudentPlacement(tx, {
          studentId: student.id,
          classroomId: cls.id,
        }),
      );

      await testPrisma.$transaction((tx) =>
        removeStudentFromClassroom(tx, {
          classroomId: cls.id,
          classroomTeacherId: teacher.id,
          studentId: student.id,
        }),
      );

      const remaining = await testPrisma.classroomMember.findMany({
        where: { classroomId: cls.id, studentId: student.id },
      });
      expect(remaining).toHaveLength(0);

      const refreshed = await testPrisma.user.findUniqueOrThrow({
        where: { id: student.id },
      });
      expect(refreshed.assignedTeacherId).toBeNull();
    });

    it("preserves assignedTeacherId when the student is assigned to a different teacher", async () => {
      const teacherA = await createUser("TEACHER");
      const teacherB = await createUser("TEACHER");
      const student = await createUser("STUDENT", teacherB.id);
      const archivedClassA = await createClassroom(teacherA.id, { isArchived: true });

      await testPrisma.classroomMember.create({
        data: { classroomId: archivedClassA.id, studentId: student.id },
      });

      await testPrisma.$transaction((tx) =>
        removeStudentFromClassroom(tx, {
          classroomId: archivedClassA.id,
          classroomTeacherId: teacherA.id,
          studentId: student.id,
        }),
      );

      const refreshed = await testPrisma.user.findUniqueOrThrow({
        where: { id: student.id },
      });
      expect(refreshed.assignedTeacherId).toBe(teacherB.id);
    });

    it("preserves assignedTeacherId when the student still has another active classroom with the same teacher", async () => {
      const teacher = await createUser("TEACHER");
      const student = await createUser("STUDENT", teacher.id);
      const cls1 = await createClassroom(teacher.id);
      const cls2 = await createClassroom(teacher.id);

      await testPrisma.classroomMember.createMany({
        data: [
          { classroomId: cls1.id, studentId: student.id },
          { classroomId: cls2.id, studentId: student.id },
        ],
      });

      await testPrisma.$transaction((tx) =>
        removeStudentFromClassroom(tx, {
          classroomId: cls1.id,
          classroomTeacherId: teacher.id,
          studentId: student.id,
        }),
      );

      const refreshed = await testPrisma.user.findUniqueOrThrow({
        where: { id: student.id },
      });
      expect(refreshed.assignedTeacherId).toBe(teacher.id);
    });
  });

  describe("pruneConflictingMembersAndSyncOnUnarchive", () => {
    it("prunes students who joined another active class or another teacher's 1-on-1, and syncs kept members", async () => {
      const oldTeacher = await createUser("TEACHER");
      const newTeacher = await createUser("TEACHER");
      const rivalTeacher = await createUser("TEACHER");

      const studentKeptUnassigned = await createUser("STUDENT", null);
      const studentKeptOldTeacher = await createUser("STUDENT", oldTeacher.id);
      const studentJoinedOtherClass = await createUser("STUDENT", rivalTeacher.id);
      const studentOneOnOneRival = await createUser("STUDENT", rivalTeacher.id);

      const unarchivedClass = await createClassroom(newTeacher.id, { isArchived: false });
      const rivalActiveClass = await createClassroom(rivalTeacher.id, { isArchived: false });

      // All 4 were historically in `unarchivedClass`; one joined `rivalActiveClass` while archived.
      await testPrisma.classroomMember.createMany({
        data: [
          { classroomId: unarchivedClass.id, studentId: studentKeptUnassigned.id },
          { classroomId: unarchivedClass.id, studentId: studentKeptOldTeacher.id },
          { classroomId: unarchivedClass.id, studentId: studentJoinedOtherClass.id },
          { classroomId: unarchivedClass.id, studentId: studentOneOnOneRival.id },
          { classroomId: rivalActiveClass.id, studentId: studentJoinedOtherClass.id },
        ],
      });

      await testPrisma.$transaction((tx) =>
        pruneConflictingMembersAndSyncOnUnarchive(tx, {
          classroomId: unarchivedClass.id,
          teacherId: newTeacher.id,
          previousTeacherId: oldTeacher.id,
        }),
      );

      const remainingMembers = await testPrisma.classroomMember.findMany({
        where: { classroomId: unarchivedClass.id },
        select: { studentId: true },
      });
      expect(new Set(remainingMembers.map((m) => m.studentId))).toEqual(
        new Set([studentKeptUnassigned.id, studentKeptOldTeacher.id]),
      );

      // Verify assignedTeacherId across all 4 students
      const users = await testPrisma.user.findMany({
        where: {
          id: {
            in: [
              studentKeptUnassigned.id,
              studentKeptOldTeacher.id,
              studentJoinedOtherClass.id,
              studentOneOnOneRival.id,
            ],
          },
        },
        select: { id: true, assignedTeacherId: true },
      });
      const teacherByStudent = new Map(users.map((u) => [u.id, u.assignedTeacherId]));
      expect(teacherByStudent.get(studentKeptUnassigned.id)).toBe(newTeacher.id);
      expect(teacherByStudent.get(studentKeptOldTeacher.id)).toBe(newTeacher.id);
      expect(teacherByStudent.get(studentJoinedOtherClass.id)).toBe(rivalTeacher.id);
      expect(teacherByStudent.get(studentOneOnOneRival.id)).toBe(rivalTeacher.id);

      // Student's membership in rivalActiveClass was untouched
      const rivalMembership = await testPrisma.classroomMember.findUnique({
        where: {
          classroomId_studentId: {
            classroomId: rivalActiveClass.id,
            studentId: studentJoinedOtherClass.id,
          },
        },
      });
      expect(rivalMembership).not.toBeNull();
    });

    it("handles an empty archived classroom cleanly without error", async () => {
      const teacher = await createUser("TEACHER");
      const emptyClass = await createClassroom(teacher.id);

      await expect(
        testPrisma.$transaction((tx) =>
          pruneConflictingMembersAndSyncOnUnarchive(tx, {
            classroomId: emptyClass.id,
            teacherId: teacher.id,
          }),
        ),
      ).resolves.toBeUndefined();
    });
  });

  describe("syncClassroomTeacherReassignment", () => {
    it("updates assignedTeacherId for enrolled students when an active classroom changes teachers", async () => {
      const teacherA = await createUser("TEACHER");
      const teacherB = await createUser("TEACHER");
      const member1 = await createUser("STUDENT", teacherA.id);
      const member2 = await createUser("STUDENT", teacherA.id);
      const outsider = await createUser("STUDENT", teacherA.id);

      const cls = await createClassroom(teacherA.id);
      await testPrisma.classroomMember.createMany({
        data: [
          { classroomId: cls.id, studentId: member1.id },
          { classroomId: cls.id, studentId: member2.id },
        ],
      });

      await testPrisma.$transaction((tx) =>
        syncClassroomTeacherReassignment(tx, {
          classroomId: cls.id,
          newTeacherId: teacherB.id,
          isArchived: false,
        }),
      );

      const [m1, m2, out] = await Promise.all([
        testPrisma.user.findUniqueOrThrow({ where: { id: member1.id } }),
        testPrisma.user.findUniqueOrThrow({ where: { id: member2.id } }),
        testPrisma.user.findUniqueOrThrow({ where: { id: outsider.id } }),
      ]);
      expect(m1.assignedTeacherId).toBe(teacherB.id);
      expect(m2.assignedTeacherId).toBe(teacherB.id);
      expect(out.assignedTeacherId).toBe(teacherA.id);
    });

    it("does nothing when the classroom is archived so former students are never hijacked", async () => {
      const teacherA = await createUser("TEACHER");
      const teacherB = await createUser("TEACHER");
      const formerMember = await createUser("STUDENT", teacherA.id);
      const archivedCls = await createClassroom(teacherA.id, { isArchived: true });

      await testPrisma.classroomMember.create({
        data: { classroomId: archivedCls.id, studentId: formerMember.id },
      });

      await testPrisma.$transaction((tx) =>
        syncClassroomTeacherReassignment(tx, {
          classroomId: archivedCls.id,
          newTeacherId: teacherB.id,
          isArchived: true,
        }),
      );

      const refreshed = await testPrisma.user.findUniqueOrThrow({
        where: { id: formerMember.id },
      });
      expect(refreshed.assignedTeacherId).toBe(teacherA.id);
    });
  });
});

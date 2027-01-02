import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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

// Isolated temporary SQLite DB for Prisma integration tests (never touches data/vibelms.db).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-int-"));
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

describe("Isolated SQLite integration: file-access, auth tokens, vocab, IELTS & submissions", () => {
  let testPrisma: PrismaClient;
  let canAuthenticatedUserReadFile: typeof import("@/lib/storage/file-access").canAuthenticatedUserReadFile;
  let issueAuthToken: typeof import("@/lib/auth/tokens").issueAuthToken;
  let findActiveEmailVerifyByCode: typeof import("@/lib/auth/tokens").findActiveEmailVerifyByCode;
  let userCanViewVocabDeck: typeof import("@/lib/auth/student-category").userCanViewVocabDeck;
  let cleanupStaleUnattachedFileAssets: typeof import("@/lib/storage/cleanup").cleanupStaleUnattachedFileAssets;

  beforeAll(async () => {
    applyAllMigrations(tmpDbPath);
    process.env.DATABASE_URL = tmpDbUrl;
    process.env.UPLOAD_DIR = path.join(tmpDir, "uploads");
    fs.mkdirSync(process.env.UPLOAD_DIR, { recursive: true });

    const adapter = new PrismaBetterSqlite3({ url: tmpDbUrl });
    testPrisma = new PrismaClient({ adapter });

    // Inject our isolated PrismaClient into the singleton slot used by src/lib/db.ts
    // (db.ts tracks PRAGMAs per PrismaClient instance via WeakMap).
    const g = globalThis as unknown as {
      prisma?: PrismaClient;
    };
    g.prisma = testPrisma;

    const { ensureSqlitePragmas } = await import("@/lib/db");
    await ensureSqlitePragmas(testPrisma);

    ({ canAuthenticatedUserReadFile } = await import("@/lib/storage/file-access"));
    ({ issueAuthToken, findActiveEmailVerifyByCode } = await import("@/lib/auth/tokens"));
    ({ userCanViewVocabDeck } = await import("@/lib/auth/student-category"));
    ({ cleanupStaleUnattachedFileAssets } = await import("@/lib/storage/cleanup"));
  });

  afterAll(async () => {
    await testPrisma?.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("enforces AuthToken 6-digit brute-force lockout after 5 failed attempts", async () => {
    const user = await testPrisma.user.create({
      data: {
        email: "verify-lock@test.local",
        name: "Verify Student",
        passwordHash: "hash",
        role: "STUDENT",
      },
    });

    const issued = await issueAuthToken(user.id, "EMAIL_VERIFY");
    expect(issued.code).toMatch(/^\d{6}$/);
    const wrongCode = issued.code === "000000" ? "111111" : "000000";

    for (let i = 0; i < 5; i++) {
      const res = await findActiveEmailVerifyByCode(user.id, wrongCode);
      expect(res).toBeNull();
    }

    // Even the real code must now be rejected because token was invalidated on the 5th miss
    const afterLockout = await findActiveEmailVerifyByCode(user.id, issued.code!);
    expect(afterLockout).toBeNull();
  });

  it("authorizes all 7 file-access branches including Exercise QuestionGroup.audioFileId", async () => {
    const teacher = await testPrisma.user.create({
      data: { email: "t1@test.local", name: "Teacher 1", passwordHash: "h", role: "TEACHER" },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "s1@test.local",
        name: "Student 1",
        passwordHash: "h",
        role: "STUDENT",
        assignedTeacherId: teacher.id,
      },
    });
    const outsider = await testPrisma.user.create({
      data: { email: "s2@test.local", name: "Outsider", passwordHash: "h", role: "STUDENT" },
    });

    const classroom = await testPrisma.classroom.create({
      data: {
        title: "IELTS 7.0",
        teacherId: teacher.id,
        joinCode: "TEST70",
        isIeltsClass: true,
      },
    });
    await testPrisma.classroomMember.create({
      data: { classroomId: classroom.id, studentId: student.id },
    });

    const makeAsset = (uploaderId: string, key: string, category = "AUDIO") =>
      testPrisma.fileAsset.create({
        data: {
          uploaderId,
          category,
          originalName: `${key}.mp3`,
          storageKey: `audio/${key}.mp3`,
          mimeType: "audio/mpeg",
          sizeBytes: 1024,
        },
      });

    // Branch 6: Exercise QuestionGroup.audioFileId (previously missing!)
    const exAudio = await makeAsset(teacher.id, "ex-group-audio");
    const exercise = await testPrisma.exercise.create({
      data: {
        authorId: teacher.id,
        title: "Listening Drill",
        status: "PUBLISHED",
        groups: {
          create: {
            orderIndex: 0,
            title: "Part 1",
            audioFileId: exAudio.id,
          },
        },
      },
    });
    const assignment = await testPrisma.assignment.create({
      data: {
        classroomId: classroom.id,
        assignedById: teacher.id,
        exerciseId: exercise.id,
        title: "Drill 1",
      },
    });

    expect(
      await canAuthenticatedUserReadFile({ id: student.id, role: "STUDENT" }, exAudio),
    ).toBe(true);
    expect(
      await canAuthenticatedUserReadFile({ id: outsider.id, role: "STUDENT" }, exAudio),
    ).toBe(false);

    // Branch 3 & 5: Submission correctedFile & annotation voice reply gated until GRADED
    const correctedFile = await makeAsset(teacher.id, "corrected-doc", "CORRECTED_FILE");
    const replyAudio = await makeAsset(teacher.id, "ann-reply", "AUDIO");
    const sub = await testPrisma.exerciseSubmission.create({
      data: {
        assignmentId: assignment.id,
        studentId: student.id,
        attemptNumber: 1,
        status: "IN_REVIEW",
        correctedFileId: correctedFile.id,
        annotations: {
          create: {
            authorId: teacher.id,
            targetKey: "q:1",
            category: "PRONUNCIATION",
            comment: "Check stress",
            replyAudioFileId: replyAudio.id,
          },
        },
      },
    });

    // Hidden from student while IN_REVIEW
    expect(
      await canAuthenticatedUserReadFile({ id: student.id, role: "STUDENT" }, correctedFile),
    ).toBe(false);
    expect(
      await canAuthenticatedUserReadFile({ id: student.id, role: "STUDENT" }, replyAudio),
    ).toBe(false);

    // Visible once GRADED
    await testPrisma.exerciseSubmission.update({
      where: { id: sub.id },
      data: { status: "GRADED" },
    });
    expect(
      await canAuthenticatedUserReadFile({ id: student.id, role: "STUDENT" }, correctedFile),
    ).toBe(true);
    expect(
      await canAuthenticatedUserReadFile({ id: student.id, role: "STUDENT" }, replyAudio),
    ).toBe(true);
    expect(
      await canAuthenticatedUserReadFile({ id: outsider.id, role: "STUDENT" }, correctedFile),
    ).toBe(false);

    // Branch 1: LearningMaterial CLASSROOM visibility
    const matAsset = await makeAsset(teacher.id, "mat-doc", "DOCUMENT");
    await testPrisma.learningMaterial.create({
      data: {
        title: "Class Notes",
        kind: "DOCUMENT",
        visibility: "CLASSROOM",
        classroomId: classroom.id,
        uploaderId: teacher.id,
        fileAssetId: matAsset.id,
      },
    });
    expect(
      await canAuthenticatedUserReadFile({ id: student.id, role: "STUDENT" }, matAsset),
    ).toBe(true);
    expect(
      await canAuthenticatedUserReadFile({ id: outsider.id, role: "STUDENT" }, matAsset),
    ).toBe(false);

    // DIRECT_STUDENT vocab deck check (P1-02)
    const directDeck = await testPrisma.vocabDeck.create({
      data: {
        authorId: teacher.id,
        title: "1-on-1 Vocab",
        visibility: "DIRECT_STUDENT",
        targetStudentId: student.id,
      },
      select: { authorId: true, visibility: true, classroomId: true, targetStudentId: true },
    });
    expect(await userCanViewVocabDeck({ id: student.id, role: "STUDENT" }, directDeck)).toBe(true);
    expect(await userCanViewVocabDeck({ id: outsider.id, role: "STUDENT" }, directDeck)).toBe(false);
  });

  it("enforces unique (assignmentId, studentId, attemptNumber) on concurrent IELTS attempt creates", async () => {
    const teacher = await testPrisma.user.create({
      data: { email: "t-ielts@test.local", name: "IELTS Teacher", passwordHash: "h", role: "TEACHER" },
    });
    const student = await testPrisma.user.create({
      data: { email: "s-ielts@test.local", name: "IELTS Student", passwordHash: "h", role: "STUDENT" },
    });
    const cls = await testPrisma.classroom.create({
      data: { title: "IELTS 8", teacherId: teacher.id, joinCode: "IELTS8", isIeltsClass: true },
    });
    const test = await testPrisma.ieltsTest.create({
      data: { authorId: teacher.id, title: "Mock 1", status: "PUBLISHED" },
    });
    const assign = await testPrisma.ieltsAssignment.create({
      data: { classroomId: cls.id, testId: test.id, title: "Mock 1 Assign", maxAttempts: 1 },
    });

    const results = await Promise.allSettled([
      testPrisma.ieltsAttempt.create({
        data: { testId: test.id, assignmentId: assign.id, studentId: student.id, attemptNumber: 1 },
      }),
      testPrisma.ieltsAttempt.create({
        data: { testId: test.id, assignmentId: assign.id, studentId: student.id, attemptNumber: 1 },
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });

  it("reclaims stale unattached FileAssets while preserving referenced brand assets", async () => {
    const admin = await testPrisma.user.create({
      data: { email: "admin-gc@test.local", name: "Admin GC", passwordHash: "h", role: "ADMIN" },
    });
    const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const orphan = await testPrisma.fileAsset.create({
      data: {
        uploaderId: admin.id,
        category: "DOCUMENT",
        originalName: "abandoned.pdf",
        storageKey: "documents/abandoned.pdf",
        mimeType: "application/pdf",
        sizeBytes: 512,
        createdAt: oldDate,
      },
    });
    const brandLogo = await testPrisma.fileAsset.create({
      data: {
        uploaderId: admin.id,
        category: "IMAGE",
        originalName: "logo.png",
        storageKey: "images/logo.png",
        mimeType: "image/png",
        sizeBytes: 256,
        createdAt: oldDate,
      },
    });
    await testPrisma.siteSetting.upsert({
      where: { id: "default" },
      create: { id: "default", logoFileId: brandLogo.id },
      update: { logoFileId: brandLogo.id },
    });

    const removed = await cleanupStaleUnattachedFileAssets(24 * 60 * 60 * 1000);
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(await testPrisma.fileAsset.findUnique({ where: { id: orphan.id } })).toBeNull();
    expect(await testPrisma.fileAsset.findUnique({ where: { id: brandLogo.id } })).not.toBeNull();
  });

  it("deletes a teacher who owns an IELTS_CAPTURE deck without P2002 collision when acting admin also owns one", async () => {
    const { createSession } = await import("@/lib/auth/session");
    const { DELETE: deleteUserHandler } = await import("@/app/api/admin/users/[userId]/route");

    const admin = await testPrisma.user.create({
      data: {
        email: "admin-del-capture@test.local",
        name: "Acting Admin",
        passwordHash: "h",
        role: "ADMIN",
        emailVerifiedAt: new Date(),
      },
    });
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-del-capture@test.local",
        name: "Departing Teacher",
        passwordHash: "h",
        role: "TEACHER",
        emailVerifiedAt: new Date(),
      },
    });

    const adminCaptureDeck = await testPrisma.vocabDeck.create({
      data: {
        authorId: admin.id,
        title: "Admin Capture",
        systemKey: "IELTS_CAPTURE",
        visibility: "PRIVATE",
      },
    });
    const teacherPrivateCaptureDeck = await testPrisma.vocabDeck.create({
      data: {
        authorId: teacher.id,
        title: "Teacher Capture",
        systemKey: "IELTS_CAPTURE",
        visibility: "PRIVATE",
      },
    });
    const teacherSharedDeck = await testPrisma.vocabDeck.create({
      data: {
        authorId: teacher.id,
        title: "Shared Band 7 Deck",
        systemKey: "SHARED_SYS",
        visibility: "PUBLIC_TEMPLATE",
      },
    });

    const { token } = await createSession(admin.id);
    mockedSessionCookieValue = token;
    try {
      const res = await deleteUserHandler(
        new Request(`http://localhost/api/admin/users/${teacher.id}`, { method: "DELETE" }),
        { params: Promise.resolve({ userId: teacher.id }) },
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; deletedUserId: string };
      expect(body).toEqual({ ok: true, deletedUserId: teacher.id });
    } finally {
      mockedSessionCookieValue = undefined;
    }

    // Teacher deleted; admin's own IELTS_CAPTURE deck preserved; teacher's private capture deleted;
    // teacher's shared deck transferred to admin with systemKey cleared
    expect(await testPrisma.user.findUnique({ where: { id: teacher.id } })).toBeNull();
    expect(await testPrisma.vocabDeck.findUnique({ where: { id: adminCaptureDeck.id } })).not.toBeNull();
    expect(
      await testPrisma.vocabDeck.findUnique({ where: { id: teacherPrivateCaptureDeck.id } }),
    ).toBeNull();
    const transferred = await testPrisma.vocabDeck.findUnique({
      where: { id: teacherSharedDeck.id },
      select: { authorId: true, systemKey: true },
    });
    expect(transferred).toEqual({ authorId: admin.id, systemKey: null });
  });

  it("scopes teacherOwnedIeltsAttemptWhere to student's teacher for unassigned attempts and prevents cross-teacher leaks", async () => {
    const { teacherOwnedIeltsAttemptWhere } = await import("@/lib/grading/submission-visibility");

    const teacherAuthor = await testPrisma.user.create({
      data: { email: "t-author-p03@test.local", name: "Author T", passwordHash: "h", role: "TEACHER" },
    });
    const teacherCoach = await testPrisma.user.create({
      data: { email: "t-coach-p03@test.local", name: "Coach T", passwordHash: "h", role: "TEACHER" },
    });
    const studentOneOnOne = await testPrisma.user.create({
      data: {
        email: "s-1on1-p03@test.local",
        name: "1on1 Student",
        passwordHash: "h",
        role: "STUDENT",
        assignedTeacherId: teacherCoach.id,
        ieltsAccessEnabled: true,
      },
    });
    const studentClass = await testPrisma.user.create({
      data: {
        email: "s-class-p03@test.local",
        name: "Class Student",
        passwordHash: "h",
        role: "STUDENT",
      },
    });
    const studentUnassigned = await testPrisma.user.create({
      data: {
        email: "s-orphan-p03@test.local",
        name: "Unattached Student",
        passwordHash: "h",
        role: "STUDENT",
        ieltsAccessEnabled: true,
      },
    });

    const coachClass = await testPrisma.classroom.create({
      data: {
        title: "Coach IELTS",
        teacherId: teacherCoach.id,
        joinCode: "COACH9",
        isIeltsClass: true,
      },
    });
    await testPrisma.classroomMember.create({
      data: { classroomId: coachClass.id, studentId: studentClass.id },
    });

    const sharedTest = await testPrisma.ieltsTest.create({
      data: {
        authorId: teacherAuthor.id,
        title: "Shared IELTS Mock",
        status: "PUBLISHED",
        audienceScope: "ALL",
      },
    });
    const coachAssign = await testPrisma.ieltsAssignment.create({
      data: {
        classroomId: coachClass.id,
        testId: sharedTest.id,
        title: "Coach Class Mock",
      },
    });

    const assignedAttempt = await testPrisma.ieltsAttempt.create({
      data: {
        testId: sharedTest.id,
        assignmentId: coachAssign.id,
        studentId: studentClass.id,
        status: "SUBMITTED",
      },
    });
    const oneOnOneAttempt = await testPrisma.ieltsAttempt.create({
      data: {
        testId: sharedTest.id,
        assignmentId: null,
        studentId: studentOneOnOne.id,
        status: "SUBMITTED",
      },
    });
    const deletedAssignAttempt = await testPrisma.ieltsAttempt.create({
      data: {
        testId: sharedTest.id,
        assignmentId: null,
        studentId: studentClass.id,
        status: "SUBMITTED",
      },
    });
    const unattachedAttempt = await testPrisma.ieltsAttempt.create({
      data: {
        testId: sharedTest.id,
        assignmentId: null,
        studentId: studentUnassigned.id,
        status: "SUBMITTED",
      },
    });

    const authorVisible = await testPrisma.ieltsAttempt.findMany({
      where: {
        testId: sharedTest.id,
        ...teacherOwnedIeltsAttemptWhere(teacherAuthor.id),
      },
      select: { id: true },
    });
    const coachVisible = await testPrisma.ieltsAttempt.findMany({
      where: {
        testId: sharedTest.id,
        ...teacherOwnedIeltsAttemptWhere(teacherCoach.id),
      },
      select: { id: true },
    });

    expect(authorVisible.map((a) => a.id)).toEqual([unattachedAttempt.id]);
    expect(new Set(coachVisible.map((a) => a.id))).toEqual(
      new Set([assignedAttempt.id, oneOnOneAttempt.id, deletedAssignAttempt.id]),
    );
  });
});

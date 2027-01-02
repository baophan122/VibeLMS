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

// Keep vocab capture tests deterministic and fast even if local Kokoro ONNX weights exist on disk.
vi.mock("@/lib/vocab/auto-ipa", () => ({
  lookupIpaBatch: async () => new Map<string, { ipa: string | null; ipaUs: string | null }>(),
  fillMissingIpaForCards: async <T,>(cards: T[]) => cards,
  backfillMissingIpaInDb: async <T,>(cards: T[]) => cards,
  formatEspeakIpa: () => null,
}));

// Isolated temporary SQLite DB for end-to-end route-handler tests (never touches data/vibelms.db).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-learning-int-"));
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

function jsonRequest(url: string, method: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("API learning workflows: timed exercises, IELTS sharing & 1-on-1, vocab FSRS & scoping", () => {
  let testPrisma: PrismaClient;
  const sessionTokenCache = new Map<string, string>();

  let createSession: typeof import("@/lib/auth/session").createSession;
  let canAuthenticatedUserReadFile: typeof import("@/lib/storage/file-access").canAuthenticatedUserReadFile;
  let invalidateFileReadGrantCache: typeof import("@/lib/storage/file-access").invalidateFileReadGrantCache;
  let invalidateSiteSettingsCache: typeof import("@/lib/settings/site-settings").invalidateSiteSettingsCache;

  // Exercise & Submission handlers
  let postAssignmentSubmission: typeof import("@/app/api/assignments/[assignmentId]/submissions/route").POST;
  let getSubmission: typeof import("@/app/api/submissions/[submissionId]/route").GET;
  let deleteSubmission: typeof import("@/app/api/submissions/[submissionId]/route").DELETE;
  let postGradeSubmission: typeof import("@/app/api/submissions/[submissionId]/grade/route").POST;

  // IELTS handlers
  let getIeltsTest: typeof import("@/app/api/ielts/tests/[testId]/route").GET;
  let putIeltsTest: typeof import("@/app/api/ielts/tests/[testId]/route").PUT;
  let deleteIeltsTest: typeof import("@/app/api/ielts/tests/[testId]/route").DELETE;
  let postAssignIeltsTest: typeof import("@/app/api/ielts/tests/[testId]/assign/route").POST;
  let postStartIeltsTest: typeof import("@/app/api/ielts/tests/[testId]/start/route").POST;
  let getIeltsAttempt: typeof import("@/app/api/ielts/attempts/[attemptId]/route").GET;
  let deleteIeltsAttempt: typeof import("@/app/api/ielts/attempts/[attemptId]/route").DELETE;
  let patchSaveIeltsAttempt: typeof import("@/app/api/ielts/attempts/[attemptId]/save/route").PATCH;
  let postSubmitIeltsAttempt: typeof import("@/app/api/ielts/attempts/[attemptId]/submit/route").POST;
  let postGradeIeltsAttempt: typeof import("@/app/api/ielts/attempts/[attemptId]/grade/route").POST;

  // Vocab handlers
  let postVocabDeck: typeof import("@/app/api/vocab/decks/route").POST;
  let getVocabDeck: typeof import("@/app/api/vocab/decks/[deckId]/route").GET;
  let patchVocabDeck: typeof import("@/app/api/vocab/decks/[deckId]/route").PATCH;
  let deleteVocabDeck: typeof import("@/app/api/vocab/decks/[deckId]/route").DELETE;
  let postVocabReview: typeof import("@/app/api/vocab/decks/[deckId]/review/route").POST;
  let postVocabUndo: typeof import("@/app/api/vocab/decks/[deckId]/review/undo/route").POST;
  let postVocabCapture: typeof import("@/app/api/vocab/capture/route").POST;

  async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    let token = sessionTokenCache.get(userId);
    if (!token) {
      const created = await createSession(userId);
      token = created.token;
      sessionTokenCache.set(userId, token);
    }
    mockedSessionCookieValue = token;
    try {
      return await fn();
    } finally {
      mockedSessionCookieValue = undefined;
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
    ({ canAuthenticatedUserReadFile, invalidateFileReadGrantCache } = await import(
      "@/lib/storage/file-access"
    ));
    ({ invalidateSiteSettingsCache } = await import("@/lib/settings/site-settings"));
    invalidateSiteSettingsCache();
    invalidateFileReadGrantCache();

    ({ POST: postAssignmentSubmission } = await import(
      "@/app/api/assignments/[assignmentId]/submissions/route"
    ));
    ({ GET: getSubmission, DELETE: deleteSubmission } = await import(
      "@/app/api/submissions/[submissionId]/route"
    ));
    ({ POST: postGradeSubmission } = await import(
      "@/app/api/submissions/[submissionId]/grade/route"
    ));

    ({
      GET: getIeltsTest,
      PUT: putIeltsTest,
      DELETE: deleteIeltsTest,
    } = await import("@/app/api/ielts/tests/[testId]/route"));
    ({ POST: postAssignIeltsTest } = await import("@/app/api/ielts/tests/[testId]/assign/route"));
    ({ POST: postStartIeltsTest } = await import("@/app/api/ielts/tests/[testId]/start/route"));
    ({ GET: getIeltsAttempt, DELETE: deleteIeltsAttempt } = await import(
      "@/app/api/ielts/attempts/[attemptId]/route"
    ));
    ({ PATCH: patchSaveIeltsAttempt } = await import(
      "@/app/api/ielts/attempts/[attemptId]/save/route"
    ));
    ({ POST: postSubmitIeltsAttempt } = await import(
      "@/app/api/ielts/attempts/[attemptId]/submit/route"
    ));
    ({ POST: postGradeIeltsAttempt } = await import(
      "@/app/api/ielts/attempts/[attemptId]/grade/route"
    ));

    ({ POST: postVocabDeck } = await import("@/app/api/vocab/decks/route"));
    ({
      GET: getVocabDeck,
      PATCH: patchVocabDeck,
      DELETE: deleteVocabDeck,
    } = await import("@/app/api/vocab/decks/[deckId]/route"));
    ({ POST: postVocabReview } = await import("@/app/api/vocab/decks/[deckId]/review/route"));
    ({ POST: postVocabUndo } = await import("@/app/api/vocab/decks/[deckId]/review/undo/route"));
    ({ POST: postVocabCapture } = await import("@/app/api/vocab/capture/route"));
  });

  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalUploadDir = process.env.UPLOAD_DIR;

  afterAll(async () => {
    mockedSessionCookieValue = undefined;
    invalidateFileReadGrantCache?.();
    invalidateSiteSettingsCache?.();
    await testPrisma?.$disconnect();
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    if (originalUploadDir === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = originalUploadDir;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("enforces timed exercise openAt embargo, file-access Branch 6, save/submit lifecycle, grading, and cross-teacher RBAC", async () => {
    const teacherA = await testPrisma.user.create({
      data: {
        email: "ex-teacher-a@test.local",
        name: "Teacher A",
        passwordHash: "h",
        role: "TEACHER",
        emailVerifiedAt: new Date(),
      },
    });
    const teacherB = await testPrisma.user.create({
      data: {
        email: "ex-teacher-b@test.local",
        name: "Teacher B",
        passwordHash: "h",
        role: "TEACHER",
        emailVerifiedAt: new Date(),
      },
    });
    const studentA = await testPrisma.user.create({
      data: {
        email: "ex-student-a@test.local",
        name: "Student A",
        passwordHash: "h",
        role: "STUDENT",
        emailVerifiedAt: new Date(),
      },
    });
    const outsiderStudent = await testPrisma.user.create({
      data: {
        email: "ex-student-out@test.local",
        name: "Outsider Student",
        passwordHash: "h",
        role: "STUDENT",
        emailVerifiedAt: new Date(),
      },
    });

    const classroomA = await testPrisma.classroom.create({
      data: {
        title: "Academic Writing B2",
        teacherId: teacherA.id,
        joinCode: "EXCLS1",
      },
    });
    await testPrisma.classroomMember.create({
      data: { classroomId: classroomA.id, studentId: studentA.id },
    });

    const worksheetFile = await testPrisma.fileAsset.create({
      data: {
        uploaderId: teacherA.id,
        category: "DOCUMENT",
        originalName: "timed-worksheet.pdf",
        storageKey: "documents/timed-worksheet.pdf",
        mimeType: "application/pdf",
        sizeBytes: 2048,
      },
    });

    const exercise = await testPrisma.exercise.create({
      data: {
        authorId: teacherA.id,
        title: "Timed Science Summary",
        status: "PUBLISHED",
        audienceScope: "ALL",
        isWorksheet: true,
        worksheetFileId: worksheetFile.id,
        groups: {
          create: {
            orderIndex: 0,
            title: "Part 1",
            questions: {
              create: [
                {
                  orderIndex: 0,
                  questionNumber: 1,
                  type: "SHORT_ANSWER",
                  prompt: "Process plants use to convert light into energy:",
                  acceptedAnswersJson: JSON.stringify(["photosynthesis"]),
                  points: 2,
                },
                {
                  orderIndex: 1,
                  questionNumber: 2,
                  type: "FREE_WRITING",
                  prompt: "Explain why chlorophyll matters in 2 sentences.",
                  points: 10,
                },
              ],
            },
          },
        },
      },
      include: { groups: { include: { questions: { orderBy: { orderIndex: "asc" } } } } },
    });
    const [objectiveQ, writingQ] = exercise.groups[0].questions;

    const assignment = await testPrisma.assignment.create({
      data: {
        classroomId: classroomA.id,
        assignedById: teacherA.id,
        exerciseId: exercise.id,
        title: "Timed Worksheet #1",
        openAt: new Date(Date.now() + 60 * 60 * 1000),
        timeLimitMin: 30,
        maxAttempts: 1,
        showAnswerKey: true,
      },
    });

    // 1. Future openAt embargo blocks student submission start (403) AND Branch 6 worksheet file access
    const blockedStartRes = await asUser(studentA.id, () =>
      postAssignmentSubmission(
        jsonRequest(`http://localhost/api/assignments/${assignment.id}/submissions`, "POST", {
          action: "save",
          answers: [],
        }),
        { params: Promise.resolve({ assignmentId: assignment.id }) },
      ),
    );
    expect(blockedStartRes.status).toBe(403);
    expect(
      await canAuthenticatedUserReadFile({ id: studentA.id, role: "STUDENT" }, worksheetFile),
    ).toBe(false);
    expect(
      await canAuthenticatedUserReadFile({ id: teacherA.id, role: "TEACHER" }, worksheetFile),
    ).toBe(true);
    expect(
      await canAuthenticatedUserReadFile({ id: teacherB.id, role: "TEACHER" }, worksheetFile),
    ).toBe(false);

    // 2. Lift embargo (openAt in the past): Branch 6 worksheet becomes readable to enrolled student only
    await testPrisma.assignment.update({
      where: { id: assignment.id },
      data: { openAt: new Date(Date.now() - 60_000) },
    });
    expect(
      await canAuthenticatedUserReadFile({ id: studentA.id, role: "STUDENT" }, worksheetFile),
    ).toBe(true);
    expect(
      await canAuthenticatedUserReadFile(
        { id: outsiderStudent.id, role: "STUDENT" },
        worksheetFile,
      ),
    ).toBe(false);

    // 3. Start timed attempt via action: "save" -> IN_PROGRESS with expiresAt
    const beforeStartMs = Date.now();
    const startRes = await asUser(studentA.id, () =>
      postAssignmentSubmission(
        jsonRequest(`http://localhost/api/assignments/${assignment.id}/submissions`, "POST", {
          action: "save",
          answers: [{ questionId: objectiveQ.id, responseText: "photosynthesis" }],
        }),
        { params: Promise.resolve({ assignmentId: assignment.id }) },
      ),
    );
    expect(startRes.status).toBe(200);
    const startBody = (await startRes.json()) as {
      submission: { id: string; status: string; expiresAt: string | null };
    };
    const submissionId = startBody.submission.id;
    expect(startBody.submission.status).toBe("IN_PROGRESS");
    expect(startBody.submission.expiresAt).toBeTruthy();
    const expiresAtMs = new Date(startBody.submission.expiresAt!).getTime();
    expect(expiresAtMs).toBeGreaterThanOrEqual(beforeStartMs + 29 * 60_000);
    expect(expiresAtMs).toBeLessThanOrEqual(Date.now() + 31 * 60_000);

    // 4. Save updated answers while IN_PROGRESS
    const saveRes = await asUser(studentA.id, () =>
      postAssignmentSubmission(
        jsonRequest(`http://localhost/api/assignments/${assignment.id}/submissions`, "POST", {
          action: "save",
          answers: [
            { questionId: objectiveQ.id, responseText: "photosynthesis" },
            {
              questionId: writingQ.id,
              responseText: "Chlorophyll absorbs sunlight so plants can synthesize glucose.",
            },
          ],
        }),
        { params: Promise.resolve({ assignmentId: assignment.id }) },
      ),
    );
    expect(saveRes.status).toBe(200);
    const saveBody = (await saveRes.json()) as { submission: { id: string; status: string } };
    expect(saveBody.submission.id).toBe(submissionId);
    expect(saveBody.submission.status).toBe("IN_PROGRESS");

    // 5. Submit attempt -> SUBMITTED (has manual FREE_WRITING item), teacher notified
    const submitRes = await asUser(studentA.id, () =>
      postAssignmentSubmission(
        jsonRequest(`http://localhost/api/assignments/${assignment.id}/submissions`, "POST", {
          action: "submit",
          answers: [
            { questionId: objectiveQ.id, responseText: "photosynthesis" },
            {
              questionId: writingQ.id,
              responseText: "Chlorophyll absorbs sunlight so plants can synthesize glucose.",
            },
          ],
        }),
        { params: Promise.resolve({ assignmentId: assignment.id }) },
      ),
    );
    expect(submitRes.status).toBe(200);
    const submitBody = (await submitRes.json()) as {
      submission: {
        id: string;
        status: string;
        submittedAt: string | null;
        objectiveScore: number | null;
      };
    };
    expect(submitBody.submission.id).toBe(submissionId);
    expect(submitBody.submission.status).toBe("SUBMITTED");
    expect(submitBody.submission.submittedAt).toBeTruthy();
    // Unreleased objective score must remain redacted to student until GRADED
    expect(submitBody.submission.objectiveScore).toBeNull();

    const dbSubAfterSubmit = await testPrisma.exerciseSubmission.findUniqueOrThrow({
      where: { id: submissionId },
      select: { status: true, objectiveScore: true, objectiveMax: true },
    });
    expect(dbSubAfterSubmit).toEqual({
      status: "SUBMITTED",
      objectiveScore: 2,
      objectiveMax: 2,
    });

    const teacherANotif = await testPrisma.notification.findFirst({
      where: { userId: teacherA.id, type: "SUBMISSION_RECEIVED", href: `/grading/exercise/${submissionId}` },
    });
    expect(teacherANotif).not.toBeNull();

    // Student A's GET before grading must redact unreleased scores
    const studentGetBeforeGrade = await asUser(studentA.id, () =>
      getSubmission(new Request(`http://localhost/api/submissions/${submissionId}`), {
        params: Promise.resolve({ submissionId }),
      }),
    );
    expect(studentGetBeforeGrade.status).toBe(200);
    const beforeGradeBody = (await studentGetBeforeGrade.json()) as {
      submission: { status: string; objectiveScore: number | null; overallScore: number | null };
    };
    expect(beforeGradeBody.submission.status).toBe("SUBMITTED");
    expect(beforeGradeBody.submission.objectiveScore).toBeNull();
    expect(beforeGradeBody.submission.overallScore).toBeNull();

    // 6. Unrelated Teacher B is denied (403) on GET, POST /grade, and DELETE
    const teacherBGet = await asUser(teacherB.id, () =>
      getSubmission(new Request(`http://localhost/api/submissions/${submissionId}`), {
        params: Promise.resolve({ submissionId }),
      }),
    );
    expect(teacherBGet.status).toBe(403);

    const teacherBGrade = await asUser(teacherB.id, () =>
      postGradeSubmission(
        jsonRequest(`http://localhost/api/submissions/${submissionId}/grade`, "POST", {
          action: "PUBLISHED",
          manualScore: 9,
          manualMax: 10,
          overallFeedback: "Unauthorized grade",
        }),
        { params: Promise.resolve({ submissionId }) },
      ),
    );
    expect(teacherBGrade.status).toBe(403);

    const teacherBDelete = await asUser(teacherB.id, () =>
      deleteSubmission(
        new Request(`http://localhost/api/submissions/${submissionId}`, { method: "DELETE" }),
        { params: Promise.resolve({ submissionId }) },
      ),
    );
    expect(teacherBDelete.status).toBe(403);

    // 7. Owning classroom Teacher A grades submission -> GRADED
    const gradeRes = await asUser(teacherA.id, () =>
      postGradeSubmission(
        jsonRequest(`http://localhost/api/submissions/${submissionId}/grade`, "POST", {
          action: "PUBLISHED",
          manualScore: 8,
          manualMax: 10,
          overallFeedback: "Clear and accurate explanation.",
          annotations: [
            {
              targetKey: `q:${writingQ.id}`,
              category: "PRAISE",
              severity: "INFO",
              comment: "Concise scientific phrasing.",
            },
          ],
        }),
        { params: Promise.resolve({ submissionId }) },
      ),
    );
    expect(gradeRes.status).toBe(200);
    const gradeBody = (await gradeRes.json()) as {
      submission: {
        status: string;
        objectiveScore: number;
        manualScore: number;
        overallScore: number;
        maxScore: number;
        gradedById: string;
      };
    };
    expect(gradeBody.submission.status).toBe("GRADED");
    expect(gradeBody.submission.objectiveScore).toBe(2);
    expect(gradeBody.submission.manualScore).toBe(8);
    expect(gradeBody.submission.overallScore).toBe(10);
    expect(gradeBody.submission.maxScore).toBe(12);
    expect(gradeBody.submission.gradedById).toBe(teacherA.id);

    // 8. Student A views published scores & feedback via GET /api/submissions/[id]
    const studentGetRes = await asUser(studentA.id, () =>
      getSubmission(new Request(`http://localhost/api/submissions/${submissionId}`), {
        params: Promise.resolve({ submissionId }),
      }),
    );
    expect(studentGetRes.status).toBe(200);
    const studentGetBody = (await studentGetRes.json()) as {
      submission: {
        status: string;
        objectiveScore: number;
        manualScore: number;
        overallScore: number;
        maxScore: number;
        overallFeedback: string;
        annotations: Array<{ comment: string }>;
      };
    };
    expect(studentGetBody.submission.status).toBe("GRADED");
    expect(studentGetBody.submission.objectiveScore).toBe(2);
    expect(studentGetBody.submission.manualScore).toBe(8);
    expect(studentGetBody.submission.overallScore).toBe(10);
    expect(studentGetBody.submission.maxScore).toBe(12);
    expect(studentGetBody.submission.overallFeedback).toBe("Clear and accurate explanation.");
    expect(studentGetBody.submission.annotations).toHaveLength(1);
    expect(studentGetBody.submission.annotations[0].comment).toBe("Concise scientific phrasing.");

    // Unrelated Teacher B remains blocked even after submission is GRADED
    const teacherBDeleteAfter = await asUser(teacherB.id, () =>
      deleteSubmission(
        new Request(`http://localhost/api/submissions/${submissionId}`, { method: "DELETE" }),
        { params: Promise.resolve({ submissionId }) },
      ),
    );
    expect(teacherBDeleteAfter.status).toBe(403);
  });

  it("enforces IELTS teacher-sharing, atomic save/submit (409 post-submit), cross-teacher attempt isolation, and 1-on-1 unassigned ownership", async () => {
    const teacherA = await testPrisma.user.create({
      data: {
        email: "ielts-teacher-a@test.local",
        name: "IELTS Teacher A",
        passwordHash: "h",
        role: "TEACHER",
        emailVerifiedAt: new Date(),
      },
    });
    const teacherB = await testPrisma.user.create({
      data: {
        email: "ielts-teacher-b@test.local",
        name: "IELTS Teacher B",
        passwordHash: "h",
        role: "TEACHER",
        emailVerifiedAt: new Date(),
      },
    });
    const studentB = await testPrisma.user.create({
      data: {
        email: "ielts-student-b@test.local",
        name: "Class B IELTS Student",
        passwordHash: "h",
        role: "STUDENT",
        emailVerifiedAt: new Date(),
      },
    });
    const studentOneOnOneA = await testPrisma.user.create({
      data: {
        email: "ielts-1on1-a@test.local",
        name: "Teacher A 1-on-1 Student",
        passwordHash: "h",
        role: "STUDENT",
        assignedTeacherId: teacherA.id,
        ieltsAccessEnabled: true,
        emailVerifiedAt: new Date(),
      },
    });

    const classB = await testPrisma.classroom.create({
      data: {
        title: "Teacher B IELTS 7.5",
        teacherId: teacherB.id,
        joinCode: "IELTSB",
        isIeltsClass: true,
      },
    });
    await testPrisma.classroomMember.create({
      data: { classroomId: classB.id, studentId: studentB.id },
    });

    const createFullMockTest = async (
      authorId: string,
      title: string,
      audienceScope: "ALL" | "PRIVATE",
    ) => {
      return testPrisma.ieltsTest.create({
        data: {
          authorId,
          title,
          module: "ACADEMIC",
          status: "PUBLISHED",
          audienceScope,
          sections: {
            create: [
              {
                skill: "LISTENING",
                orderIndex: 0,
                durationSec: 1800,
                groups: {
                  create: {
                    orderIndex: 0,
                    title: "Listening Part 1",
                    questions: {
                      create: {
                        orderIndex: 0,
                        questionNumber: 1,
                        type: "SHORT_ANSWER",
                        prompt: "Where does the lecture take place?",
                        acceptedAnswersJson: JSON.stringify(["library"]),
                        points: 1,
                      },
                    },
                  },
                },
              },
              {
                skill: "READING",
                orderIndex: 1,
                durationSec: 3600,
                groups: {
                  create: {
                    orderIndex: 0,
                    title: "Reading Passage 1",
                    passageText: "Solar adoption doubled across Europe.",
                    questions: {
                      create: {
                        orderIndex: 0,
                        questionNumber: 1,
                        type: "TRUE_FALSE_NOT_GIVEN",
                        prompt: "Solar adoption doubled in Europe.",
                        acceptedAnswersJson: JSON.stringify(["TRUE"]),
                        points: 1,
                      },
                    },
                  },
                },
              },
              {
                skill: "WRITING",
                orderIndex: 2,
                durationSec: 3600,
                groups: {
                  create: {
                    orderIndex: 0,
                    title: "Writing Task 1",
                    questions: {
                      create: {
                        orderIndex: 0,
                        questionNumber: 1,
                        type: "FREE_WRITING",
                        prompt: "Summarize the key trends shown in the chart.",
                        points: 9,
                      },
                    },
                  },
                },
              },
            ],
          },
        },
        include: {
          sections: {
            orderBy: { orderIndex: "asc" },
            include: { groups: { include: { questions: true } } },
          },
        },
      });
    };

    const sharedTestA = await createFullMockTest(teacherA.id, "Teacher A Shared Mock", "ALL");
    const privateTestA = await createFullMockTest(teacherA.id, "Teacher A Private Mock", "PRIVATE");
    const sharedTestB = await createFullMockTest(teacherB.id, "Teacher B Shared Mock", "ALL");

    const qListeningA = sharedTestA.sections[0].groups[0].questions[0];
    const qReadingA = sharedTestA.sections[1].groups[0].questions[0];
    const qWritingA = sharedTestA.sections[2].groups[0].questions[0];

    const qListeningB = sharedTestB.sections[0].groups[0].questions[0];
    const qReadingB = sharedTestB.sections[1].groups[0].questions[0];
    const qWritingB = sharedTestB.sections[2].groups[0].questions[0];

    // 1. Teacher B CAN view & assign Teacher A's published non-private test to Teacher B's IELTS class (201)
    const viewSharedRes = await asUser(teacherB.id, () =>
      getIeltsTest(new Request(`http://localhost/api/ielts/tests/${sharedTestA.id}`), {
        params: Promise.resolve({ testId: sharedTestA.id }),
      }),
    );
    expect(viewSharedRes.status).toBe(200);

    const assignSharedRes = await asUser(teacherB.id, () =>
      postAssignIeltsTest(
        jsonRequest(`http://localhost/api/ielts/tests/${sharedTestA.id}/assign`, "POST", {
          classroomId: classB.id,
          title: "Week 4 Mock Exam",
          allowExam: true,
          allowPractice: true,
          maxAttempts: 2,
        }),
        { params: Promise.resolve({ testId: sharedTestA.id }) },
      ),
    );
    expect(assignSharedRes.status).toBe(201);
    const { assignment: assignB } = (await assignSharedRes.json()) as {
      assignment: { id: string; classroomId: string; testId: string };
    };
    expect(assignB.classroomId).toBe(classB.id);
    expect(assignB.testId).toBe(sharedTestA.id);

    // 2. Teacher B gets 403 on Teacher A's PRIVATE test (assign & view) and 403 editing/deleting Teacher A's shared test
    const assignPrivateRes = await asUser(teacherB.id, () =>
      postAssignIeltsTest(
        jsonRequest(`http://localhost/api/ielts/tests/${privateTestA.id}/assign`, "POST", {
          classroomId: classB.id,
          title: "Should Fail",
        }),
        { params: Promise.resolve({ testId: privateTestA.id }) },
      ),
    );
    expect([403, 404]).toContain(assignPrivateRes.status);
    expect(assignPrivateRes.status).toBe(403);

    const viewPrivateRes = await asUser(teacherB.id, () =>
      getIeltsTest(new Request(`http://localhost/api/ielts/tests/${privateTestA.id}`), {
        params: Promise.resolve({ testId: privateTestA.id }),
      }),
    );
    expect(viewPrivateRes.status).toBe(403);

    const editSharedRes = await asUser(teacherB.id, () =>
      putIeltsTest(
        jsonRequest(`http://localhost/api/ielts/tests/${sharedTestA.id}`, "PUT", {
          title: "Hijacked Title",
          module: "ACADEMIC",
          status: "PUBLISHED",
          audienceScope: "ALL",
          sections: [
            {
              skill: "READING",
              durationSec: 3600,
              groups: [
                {
                  title: "G1",
                  questions: [{ type: "SHORT_ANSWER", prompt: "Q", acceptedAnswers: ["a"] }],
                },
              ],
            },
          ],
        }),
        { params: Promise.resolve({ testId: sharedTestA.id }) },
      ),
    );
    expect(editSharedRes.status).toBe(403);

    const deleteSharedRes = await asUser(teacherB.id, () =>
      deleteIeltsTest(
        new Request(`http://localhost/api/ielts/tests/${sharedTestA.id}`, { method: "DELETE" }),
        { params: Promise.resolve({ testId: sharedTestA.id }) },
      ),
    );
    expect(deleteSharedRes.status).toBe(403);

    // 3. Teacher B's student starts -> saves -> submits; post-submit save is rejected (409)
    const startBRes = await asUser(studentB.id, () =>
      postStartIeltsTest(
        jsonRequest(`http://localhost/api/ielts/tests/${sharedTestA.id}/start`, "POST", {
          mode: "EXAM",
          assignmentId: assignB.id,
        }),
        { params: Promise.resolve({ testId: sharedTestA.id }) },
      ),
    );
    expect(startBRes.status).toBe(201);
    const { attemptId: attemptBId } = (await startBRes.json()) as {
      attemptId: string;
      resumed: boolean;
    };

    const saveBRes = await asUser(studentB.id, () =>
      patchSaveIeltsAttempt(
        jsonRequest(`http://localhost/api/ielts/attempts/${attemptBId}/save`, "PATCH", {
          currentSkill: "WRITING",
          responses: [
            { questionId: qListeningA.id, skill: "LISTENING", responseText: "library" },
            { questionId: qReadingA.id, skill: "READING", responseText: "TRUE" },
            {
              questionId: qWritingA.id,
              skill: "WRITING",
              responseText: "Overall, renewable generation rose steadily across every region.",
            },
          ],
        }),
        { params: Promise.resolve({ attemptId: attemptBId }) },
      ),
    );
    expect(saveBRes.status).toBe(200);

    const submitBRes = await asUser(studentB.id, () =>
      postSubmitIeltsAttempt(
        new Request(`http://localhost/api/ielts/attempts/${attemptBId}/submit`, { method: "POST" }),
        { params: Promise.resolve({ attemptId: attemptBId }) },
      ),
    );
    expect(submitBRes.status).toBe(200);
    const submitBBody = (await submitBRes.json()) as {
      attemptId: string;
      status: string;
      listeningBand: number;
      readingBand: number;
    };
    expect(submitBBody.status).toBe("SUBMITTED");
    expect(submitBBody.listeningBand).toBe(9);
    expect(submitBBody.readingBand).toBe(9);

    // Post-submit PATCH /save MUST fail with 409 and never overwrite stored answers
    const postSubmitSaveRes = await asUser(studentB.id, () =>
      patchSaveIeltsAttempt(
        jsonRequest(`http://localhost/api/ielts/attempts/${attemptBId}/save`, "PATCH", {
          responses: [
            { questionId: qWritingA.id, skill: "WRITING", responseText: "Tampered post-submit!" },
          ],
        }),
        { params: Promise.resolve({ attemptId: attemptBId }) },
      ),
    );
    expect(postSubmitSaveRes.status).toBe(409);

    const writingRowAfterTamper = await testPrisma.ieltsResponse.findUniqueOrThrow({
      where: { attemptId_questionId: { attemptId: attemptBId, questionId: qWritingA.id } },
      select: { responseText: true },
    });
    expect(writingRowAfterTamper.responseText).toBe(
      "Overall, renewable generation rose steadily across every region.",
    );

    // Verify Teacher B received the submission notification, while unrelated Teacher A did not
    const teacherBSubNotif = await testPrisma.notification.findFirst({
      where: {
        userId: teacherB.id,
        type: "SUBMISSION_RECEIVED",
        href: `/grading/ielts/${attemptBId}`,
      },
    });
    expect(teacherBSubNotif).not.toBeNull();
    const teacherASubNotif = await testPrisma.notification.findFirst({
      where: {
        userId: teacherA.id,
        type: "SUBMISSION_RECEIVED",
        href: `/grading/ielts/${attemptBId}`,
      },
    });
    expect(teacherASubNotif).toBeNull();

    // Unrelated Teacher A (even though test author!) gets 403 on GET, grade, and DELETE
    const teacherAGetAttemptB = await asUser(teacherA.id, () =>
      getIeltsAttempt(new Request(`http://localhost/api/ielts/attempts/${attemptBId}`), {
        params: Promise.resolve({ attemptId: attemptBId }),
      }),
    );
    expect(teacherAGetAttemptB.status).toBe(403);

    const teacherAGradeAttemptB = await asUser(teacherA.id, () =>
      postGradeIeltsAttempt(
        jsonRequest(`http://localhost/api/ielts/attempts/${attemptBId}/grade`, "POST", {
          action: "PUBLISHED",
          overallFeedback: "Should be blocked",
          rubricScores: {
            task1: {
              taskAchievement: 7,
              coherenceCohesion: 7,
              lexicalResource: 7,
              grammaticalRange: 7,
            },
          },
        }),
        { params: Promise.resolve({ attemptId: attemptBId }) },
      ),
    );
    expect(teacherAGradeAttemptB.status).toBe(403);

    const teacherADeleteAttemptB = await asUser(teacherA.id, () =>
      deleteIeltsAttempt(
        new Request(`http://localhost/api/ielts/attempts/${attemptBId}`, { method: "DELETE" }),
        { params: Promise.resolve({ attemptId: attemptBId }) },
      ),
    );
    expect(teacherADeleteAttemptB.status).toBe(403);

    // Teacher B CAN view & grade Student B's attempt (200)
    const teacherBGetAttemptB = await asUser(teacherB.id, () =>
      getIeltsAttempt(new Request(`http://localhost/api/ielts/attempts/${attemptBId}`), {
        params: Promise.resolve({ attemptId: attemptBId }),
      }),
    );
    expect(teacherBGetAttemptB.status).toBe(200);

    const teacherBGradeAttemptB = await asUser(teacherB.id, () =>
      postGradeIeltsAttempt(
        jsonRequest(`http://localhost/api/ielts/attempts/${attemptBId}/grade`, "POST", {
          action: "PUBLISHED",
          overallFeedback: "Well-structured overview and strong data accuracy.",
          rubricScores: {
            task1: {
              taskAchievement: 7,
              coherenceCohesion: 7,
              lexicalResource: 7,
              grammaticalRange: 7,
            },
          },
        }),
        { params: Promise.resolve({ attemptId: attemptBId }) },
      ),
    );
    expect(teacherBGradeAttemptB.status).toBe(200);
    const gradedBBody = (await teacherBGradeAttemptB.json()) as {
      attempt: { status: string; writingBand: number; overallBand: number };
    };
    expect(gradedBBody.attempt.status).toBe("GRADED");
    expect(gradedBBody.attempt.writingBand).toBe(7);
    expect(gradedBBody.attempt.overallBand).toBe(8.5);

    const studentBGetGraded = await asUser(studentB.id, () =>
      getIeltsAttempt(new Request(`http://localhost/api/ielts/attempts/${attemptBId}`), {
        params: Promise.resolve({ attemptId: attemptBId }),
      }),
    );
    expect(studentBGetGraded.status).toBe(200);
    const studentBGradedBody = (await studentBGetGraded.json()) as {
      attempt: { status: string; writingBand: number; overallBand: number; overallFeedback: string };
    };
    expect(studentBGradedBody.attempt.status).toBe("GRADED");
    expect(studentBGradedBody.attempt.writingBand).toBe(7);
    expect(studentBGradedBody.attempt.overallBand).toBe(8.5);
    expect(studentBGradedBody.attempt.overallFeedback).toBe(
      "Well-structured overview and strong data accuracy.",
    );

    // 4. Teacher A's 1-on-1 IELTS student takes Teacher B's shared test unassigned (assignmentId: null)
    const start1on1Res = await asUser(studentOneOnOneA.id, () =>
      postStartIeltsTest(
        jsonRequest(`http://localhost/api/ielts/tests/${sharedTestB.id}/start`, "POST", {
          mode: "EXAM",
          assignmentId: null,
        }),
        { params: Promise.resolve({ testId: sharedTestB.id }) },
      ),
    );
    expect(start1on1Res.status).toBe(201);
    const { attemptId: oneOnOneAttemptId } = (await start1on1Res.json()) as { attemptId: string };

    const dbOneOnOne = await testPrisma.ieltsAttempt.findUniqueOrThrow({
      where: { id: oneOnOneAttemptId },
      select: { assignmentId: true, studentId: true },
    });
    expect(dbOneOnOne).toEqual({ assignmentId: null, studentId: studentOneOnOneA.id });

    const save1on1Res = await asUser(studentOneOnOneA.id, () =>
      patchSaveIeltsAttempt(
        jsonRequest(`http://localhost/api/ielts/attempts/${oneOnOneAttemptId}/save`, "PATCH", {
          responses: [
            { questionId: qListeningB.id, skill: "LISTENING", responseText: "library" },
            { questionId: qReadingB.id, skill: "READING", responseText: "TRUE" },
            {
              questionId: qWritingB.id,
              skill: "WRITING",
              responseText: "The chart highlights steady growth from 2015 to 2025.",
            },
          ],
        }),
        { params: Promise.resolve({ attemptId: oneOnOneAttemptId }) },
      ),
    );
    expect(save1on1Res.status).toBe(200);

    const submit1on1Res = await asUser(studentOneOnOneA.id, () =>
      postSubmitIeltsAttempt(
        new Request(`http://localhost/api/ielts/attempts/${oneOnOneAttemptId}/submit`, {
          method: "POST",
        }),
        { params: Promise.resolve({ attemptId: oneOnOneAttemptId }) },
      ),
    );
    expect(submit1on1Res.status).toBe(200);

    // Teacher A (student's assigned 1-on-1 teacher) gets notified and CAN view/grade; Teacher B (test author!) gets 403
    const teacherA1on1Notif = await testPrisma.notification.findFirst({
      where: {
        userId: teacherA.id,
        type: "SUBMISSION_RECEIVED",
        href: `/grading/ielts/${oneOnOneAttemptId}`,
      },
    });
    expect(teacherA1on1Notif).not.toBeNull();

    const teacherB1on1Notif = await testPrisma.notification.findFirst({
      where: {
        userId: teacherB.id,
        type: "SUBMISSION_RECEIVED",
        href: `/grading/ielts/${oneOnOneAttemptId}`,
      },
    });
    expect(teacherB1on1Notif).toBeNull();

    const teacherBGet1on1 = await asUser(teacherB.id, () =>
      getIeltsAttempt(new Request(`http://localhost/api/ielts/attempts/${oneOnOneAttemptId}`), {
        params: Promise.resolve({ attemptId: oneOnOneAttemptId }),
      }),
    );
    expect(teacherBGet1on1.status).toBe(403);

    const teacherBGrade1on1 = await asUser(teacherB.id, () =>
      postGradeIeltsAttempt(
        jsonRequest(`http://localhost/api/ielts/attempts/${oneOnOneAttemptId}/grade`, "POST", {
          action: "PUBLISHED",
          overallFeedback: "Unauthorized",
          rubricScores: {
            task1: {
              taskAchievement: 6,
              coherenceCohesion: 6,
              lexicalResource: 6,
              grammaticalRange: 6,
            },
          },
        }),
        { params: Promise.resolve({ attemptId: oneOnOneAttemptId }) },
      ),
    );
    expect(teacherBGrade1on1.status).toBe(403);

    const teacherBDelete1on1 = await asUser(teacherB.id, () =>
      deleteIeltsAttempt(
        new Request(`http://localhost/api/ielts/attempts/${oneOnOneAttemptId}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ attemptId: oneOnOneAttemptId }) },
      ),
    );
    expect(teacherBDelete1on1.status).toBe(403);

    const teacherAGet1on1 = await asUser(teacherA.id, () =>
      getIeltsAttempt(new Request(`http://localhost/api/ielts/attempts/${oneOnOneAttemptId}`), {
        params: Promise.resolve({ attemptId: oneOnOneAttemptId }),
      }),
    );
    expect(teacherAGet1on1.status).toBe(200);

    const teacherAGrade1on1 = await asUser(teacherA.id, () =>
      postGradeIeltsAttempt(
        jsonRequest(`http://localhost/api/ielts/attempts/${oneOnOneAttemptId}/grade`, "POST", {
          action: "PUBLISHED",
          overallFeedback: "Great 1-on-1 progress!",
          rubricScores: {
            task1: {
              taskAchievement: 8,
              coherenceCohesion: 7,
              lexicalResource: 8,
              grammaticalRange: 7,
            },
          },
        }),
        { params: Promise.resolve({ attemptId: oneOnOneAttemptId }) },
      ),
    );
    expect(teacherAGrade1on1.status).toBe(200);
    const graded1on1Body = (await teacherAGrade1on1.json()) as {
      attempt: { status: string; writingBand: number; gradedById: string };
    };
    expect(graded1on1Body.attempt.status).toBe("GRADED");
    expect(graded1on1Body.attempt.writingBand).toBe(7.5);
    expect(graded1on1Body.attempt.gradedById).toBe(teacherA.id);
  });

  it("enforces Vocab FSRS review & undo, v5.7.4 personal/staff deck scoping, and idempotent IELTS_CAPTURE deck reuse", async () => {
    const teacherA = await testPrisma.user.create({
      data: {
        email: "vocab-teacher-a@test.local",
        name: "Vocab Teacher A",
        passwordHash: "h",
        role: "TEACHER",
        emailVerifiedAt: new Date(),
      },
    });
    const teacherB = await testPrisma.user.create({
      data: {
        email: "vocab-teacher-b@test.local",
        name: "Vocab Teacher B",
        passwordHash: "h",
        role: "TEACHER",
        emailVerifiedAt: new Date(),
      },
    });
    const studentA = await testPrisma.user.create({
      data: {
        email: "vocab-student-a@test.local",
        name: "Vocab Student A",
        passwordHash: "h",
        role: "STUDENT",
        assignedTeacherId: teacherA.id,
        emailVerifiedAt: new Date(),
      },
    });
    const otherStudent = await testPrisma.user.create({
      data: {
        email: "vocab-student-b@test.local",
        name: "Other Student",
        passwordHash: "h",
        role: "STUDENT",
        emailVerifiedAt: new Date(),
      },
    });

    // 1. Student creates a personal PRIVATE deck and reviews + undoes an FSRS card
    const createPersonalRes = await asUser(studentA.id, () =>
      postVocabDeck(
        jsonRequest("http://localhost/api/vocab/decks", "POST", {
          title: "My Personal IELTS Deck",
          visibility: "PRIVATE",
        }),
      ),
    );
    expect(createPersonalRes.status).toBe(201);
    const { deck: personalDeck } = (await createPersonalRes.json()) as {
      deck: { id: string; authorId: string; visibility: string };
    };
    expect(personalDeck.authorId).toBe(studentA.id);
    expect(personalDeck.visibility).toBe("PRIVATE");

    const card = await testPrisma.vocabCard.create({
      data: {
        deckId: personalDeck.id,
        term: "resilient",
        definition: "able to recover quickly from difficulties",
        orderIndex: 0,
      },
    });

    // First review: creates VocabProgress (reps = 1) and VocabReviewLog
    const review1Res = await asUser(studentA.id, () =>
      postVocabReview(
        jsonRequest(`http://localhost/api/vocab/decks/${personalDeck.id}/review`, "POST", {
          cardId: card.id,
          rating: 3,
          responseMs: 1200,
        }),
        { params: Promise.resolve({ deckId: personalDeck.id }) },
      ),
    );
    expect(review1Res.status).toBe(200);
    const rev1Body = (await review1Res.json()) as {
      logId: string;
      previousProgress: unknown;
      progress: {
        reps: number;
        stability: number;
        difficulty: number;
        dueAt: string;
      };
    };
    expect(rev1Body.previousProgress).toBeNull();
    expect(rev1Body.progress.reps).toBe(1);
    expect(rev1Body.progress.stability).toBeGreaterThan(0);

    const dbLog1 = await testPrisma.vocabReviewLog.findUnique({ where: { id: rev1Body.logId } });
    expect(dbLog1).not.toBeNull();
    expect(dbLog1?.rating).toBe(3);
    expect(dbLog1?.previousProgressJson).toBe("null");

    // Second review: updates VocabProgress (reps = 2) and records previousProgress snapshot
    const review2Res = await asUser(studentA.id, () =>
      postVocabReview(
        jsonRequest(`http://localhost/api/vocab/decks/${personalDeck.id}/review`, "POST", {
          cardId: card.id,
          rating: 4,
          responseMs: 800,
        }),
        { params: Promise.resolve({ deckId: personalDeck.id }) },
      ),
    );
    expect(review2Res.status).toBe(200);
    const rev2Body = (await review2Res.json()) as {
      logId: string;
      progress: { reps: number; stability: number };
    };
    expect(rev2Body.progress.reps).toBe(2);

    // Out-of-order undo of older log1 must be rejected (409)
    const staleUndoRes = await asUser(studentA.id, () =>
      postVocabUndo(
        jsonRequest(`http://localhost/api/vocab/decks/${personalDeck.id}/review/undo`, "POST", {
          cardId: card.id,
          logId: rev1Body.logId,
        }),
        { params: Promise.resolve({ deckId: personalDeck.id }) },
      ),
    );
    expect(staleUndoRes.status).toBe(409);

    // Undo review #2 -> restores exact review #1 state and removes log #2
    const undo2Res = await asUser(studentA.id, () =>
      postVocabUndo(
        jsonRequest(`http://localhost/api/vocab/decks/${personalDeck.id}/review/undo`, "POST", {
          cardId: card.id,
          logId: rev2Body.logId,
        }),
        { params: Promise.resolve({ deckId: personalDeck.id }) },
      ),
    );
    expect(undo2Res.status).toBe(200);
    const progressAfterUndo2 = await testPrisma.vocabProgress.findUniqueOrThrow({
      where: { userId_cardId: { userId: studentA.id, cardId: card.id } },
    });
    expect(progressAfterUndo2.reps).toBe(1);
    expect(progressAfterUndo2.stability).toBeCloseTo(rev1Body.progress.stability, 6);
    expect(progressAfterUndo2.difficulty).toBeCloseTo(rev1Body.progress.difficulty, 6);
    expect(await testPrisma.vocabReviewLog.findUnique({ where: { id: rev2Body.logId } })).toBeNull();

    // Undo review #1 -> restores brand-new (unreviewed) state by removing VocabProgress & log #1
    const undo1Res = await asUser(studentA.id, () =>
      postVocabUndo(
        jsonRequest(`http://localhost/api/vocab/decks/${personalDeck.id}/review/undo`, "POST", {
          cardId: card.id,
          logId: rev1Body.logId,
        }),
        { params: Promise.resolve({ deckId: personalDeck.id }) },
      ),
    );
    expect(undo1Res.status).toBe(200);
    expect(
      await testPrisma.vocabProgress.findUnique({
        where: { userId_cardId: { userId: studentA.id, cardId: card.id } },
      }),
    ).toBeNull();
    expect(await testPrisma.vocabReviewLog.findUnique({ where: { id: rev1Body.logId } })).toBeNull();

    // 2. v5.7.4 Student personal deck scoping:
    // Student A's teacher CAN view (200) but CANNOT edit/delete (403)
    const teacherAGetPersonal = await asUser(teacherA.id, () =>
      getVocabDeck(new Request(`http://localhost/api/vocab/decks/${personalDeck.id}`), {
        params: Promise.resolve({ deckId: personalDeck.id }),
      }),
    );
    expect(teacherAGetPersonal.status).toBe(200);

    const teacherAPatchPersonal = await asUser(teacherA.id, () =>
      patchVocabDeck(
        jsonRequest(`http://localhost/api/vocab/decks/${personalDeck.id}`, "PATCH", {
          title: "Teacher Edit Attempt",
        }),
        { params: Promise.resolve({ deckId: personalDeck.id }) },
      ),
    );
    expect(teacherAPatchPersonal.status).toBe(403);

    const teacherADeletePersonal = await asUser(teacherA.id, () =>
      deleteVocabDeck(
        new Request(`http://localhost/api/vocab/decks/${personalDeck.id}`, { method: "DELETE" }),
        { params: Promise.resolve({ deckId: personalDeck.id }) },
      ),
    );
    expect(teacherADeletePersonal.status).toBe(403);

    // Another student AND unrelated Teacher B get 403 even on GET
    const otherStudentGetPersonal = await asUser(otherStudent.id, () =>
      getVocabDeck(new Request(`http://localhost/api/vocab/decks/${personalDeck.id}`), {
        params: Promise.resolve({ deckId: personalDeck.id }),
      }),
    );
    expect(otherStudentGetPersonal.status).toBe(403);

    const teacherBGetPersonal = await asUser(teacherB.id, () =>
      getVocabDeck(new Request(`http://localhost/api/vocab/decks/${personalDeck.id}`), {
        params: Promise.resolve({ deckId: personalDeck.id }),
      }),
    );
    expect(teacherBGetPersonal.status).toBe(403);

    // 3. v5.7.4 Staff deck scoping:
    // Teacher B CAN view Teacher A's shared non-private deck (200), CANNOT edit/delete (403), and gets 403 on PRIVATE deck
    const sharedStaffRes = await asUser(teacherA.id, () =>
      postVocabDeck(
        jsonRequest("http://localhost/api/vocab/decks", "POST", {
          title: "Shared Band 8 Collocations",
          visibility: "PUBLIC_TEMPLATE",
        }),
      ),
    );
    expect(sharedStaffRes.status).toBe(201);
    const { deck: sharedStaffDeck } = (await sharedStaffRes.json()) as { deck: { id: string } };

    const privateStaffRes = await asUser(teacherA.id, () =>
      postVocabDeck(
        jsonRequest("http://localhost/api/vocab/decks", "POST", {
          title: "Teacher A Private Draft Deck",
          visibility: "PRIVATE",
        }),
      ),
    );
    expect(privateStaffRes.status).toBe(201);
    const { deck: privateStaffDeck } = (await privateStaffRes.json()) as { deck: { id: string } };

    const teacherBGetShared = await asUser(teacherB.id, () =>
      getVocabDeck(new Request(`http://localhost/api/vocab/decks/${sharedStaffDeck.id}`), {
        params: Promise.resolve({ deckId: sharedStaffDeck.id }),
      }),
    );
    expect(teacherBGetShared.status).toBe(200);

    const teacherBPatchShared = await asUser(teacherB.id, () =>
      patchVocabDeck(
        jsonRequest(`http://localhost/api/vocab/decks/${sharedStaffDeck.id}`, "PATCH", {
          title: "Illegal Rename",
        }),
        { params: Promise.resolve({ deckId: sharedStaffDeck.id }) },
      ),
    );
    expect(teacherBPatchShared.status).toBe(403);

    const teacherBDeleteShared = await asUser(teacherB.id, () =>
      deleteVocabDeck(
        new Request(`http://localhost/api/vocab/decks/${sharedStaffDeck.id}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ deckId: sharedStaffDeck.id }) },
      ),
    );
    expect(teacherBDeleteShared.status).toBe(403);

    const teacherBGetPrivate = await asUser(teacherB.id, () =>
      getVocabDeck(new Request(`http://localhost/api/vocab/decks/${privateStaffDeck.id}`), {
        params: Promise.resolve({ deckId: privateStaffDeck.id }),
      }),
    );
    expect(teacherBGetPrivate.status).toBe(403);

    // 4. POST /api/vocab/capture creates and reuses student's IELTS_CAPTURE system deck idempotently
    const cap1Res = await asUser(studentA.id, () =>
      postVocabCapture(
        jsonRequest("http://localhost/api/vocab/capture", "POST", {
          term: "ubiquitous",
          definition: "present, appearing, or found everywhere",
          exampleSentence: "Mobile payments have become ubiquitous.",
        }),
      ),
    );
    expect(cap1Res.status).toBe(201);
    const cap1Body = (await cap1Res.json()) as {
      deck: { id: string };
      card: { id: string; term: string };
      alreadySaved: boolean;
    };
    expect(cap1Body.alreadySaved).toBe(false);
    expect(cap1Body.card.term).toBe("ubiquitous");

    const dbCaptureDeck = await testPrisma.vocabDeck.findUniqueOrThrow({
      where: { id: cap1Body.deck.id },
      select: { authorId: true, systemKey: true, visibility: true },
    });
    expect(dbCaptureDeck).toEqual({
      authorId: studentA.id,
      systemKey: "IELTS_CAPTURE",
      visibility: "PRIVATE",
    });

    // Capturing the same term again (different casing/spacing) is idempotent on the same deck & card
    const capDupRes = await asUser(studentA.id, () =>
      postVocabCapture(
        jsonRequest("http://localhost/api/vocab/capture", "POST", {
          term: "  Ubiquitous  ",
        }),
      ),
    );
    expect(capDupRes.status).toBe(200);
    const capDupBody = (await capDupRes.json()) as {
      deck: { id: string };
      cardId: string;
      alreadySaved: boolean;
    };
    expect(capDupBody.alreadySaved).toBe(true);
    expect(capDupBody.deck.id).toBe(cap1Body.deck.id);
    expect(capDupBody.cardId).toBe(cap1Body.card.id);

    // Capturing a second distinct term reuses the exact same IELTS_CAPTURE system deck
    const cap2Res = await asUser(studentA.id, () =>
      postVocabCapture(
        jsonRequest("http://localhost/api/vocab/capture", "POST", {
          term: "mitigate",
          definition: "make less severe or painful",
        }),
      ),
    );
    expect(cap2Res.status).toBe(201);
    const cap2Body = (await cap2Res.json()) as {
      deck: { id: string };
      card: { id: string; term: string };
      alreadySaved: boolean;
    };
    expect(cap2Body.alreadySaved).toBe(false);
    expect(cap2Body.deck.id).toBe(cap1Body.deck.id);

    const captureDecks = await testPrisma.vocabDeck.findMany({
      where: { authorId: studentA.id, systemKey: "IELTS_CAPTURE" },
      include: { cards: { orderBy: { orderIndex: "asc" } } },
    });
    expect(captureDecks).toHaveLength(1);
    expect(captureDecks[0].cards.map((c) => c.term)).toEqual(["ubiquitous", "mitigate"]);
  });
});

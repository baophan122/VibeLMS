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

// Isolated temporary SQLite DB for route-handler body/query hygiene tests (never touches data/vibelms.db).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-body-hygiene-"));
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

describe("API integration: multipart body hygiene, /api/sessions, /api/search, and /api/dictation/progress", () => {
  let testPrisma: PrismaClient;
  let createSession: typeof import("@/lib/auth/session").createSession;
  let resetRateLimitBuckets: typeof import("@/lib/security/rate-limit").resetRateLimitBuckets;
  let invalidateFileReadGrantCache: typeof import("@/lib/storage/file-access").invalidateFileReadGrantCache;
  let invalidateSiteSettingsCache: typeof import("@/lib/settings/site-settings").invalidateSiteSettingsCache;

  let filesUploadHandler: typeof import("@/app/api/files/upload/route").POST;
  let materialsPostHandler: typeof import("@/app/api/materials/route").POST;
  let avatarPostHandler: typeof import("@/app/api/profile/avatar/route").POST;
  let shadowingCheckHandler: typeof import("@/app/api/vocab/shadowing/check/route").POST;
  let sessionsGetHandler: typeof import("@/app/api/sessions/route").GET;
  let searchGetHandler: typeof import("@/app/api/search/route").GET;
  let dictationProgressHandler: typeof import("@/app/api/dictation/progress/route").POST;

  const originalPhononPythonBin = process.env.PHONON_PYTHON_BIN;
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

    // Make isPhononRuntimeConfigured() true without spawning a worker so
    // POST /api/vocab/shadowing/check reaches readFormData() instead of short-circuiting with 503.
    process.env.PHONON_PYTHON_BIN = process.execPath;

    const adapter = new PrismaBetterSqlite3({ url: tmpDbUrl });
    testPrisma = new PrismaClient({ adapter });

    const g = globalThis as unknown as { prisma?: PrismaClient };
    g.prisma = testPrisma;

    const { ensureSqlitePragmas } = await import("@/lib/db");
    await ensureSqlitePragmas(testPrisma);

    ({ createSession } = await import("@/lib/auth/session"));
    ({ resetRateLimitBuckets } = await import("@/lib/security/rate-limit"));
    ({ invalidateFileReadGrantCache } = await import("@/lib/storage/file-access"));
    ({ invalidateSiteSettingsCache } = await import("@/lib/settings/site-settings"));

    ({ POST: filesUploadHandler } = await import("@/app/api/files/upload/route"));
    ({ POST: materialsPostHandler } = await import("@/app/api/materials/route"));
    ({ POST: avatarPostHandler } = await import("@/app/api/profile/avatar/route"));
    ({ POST: shadowingCheckHandler } = await import("@/app/api/vocab/shadowing/check/route"));
    ({ GET: sessionsGetHandler } = await import("@/app/api/sessions/route"));
    ({ GET: searchGetHandler } = await import("@/app/api/search/route"));
    ({ POST: dictationProgressHandler } = await import("@/app/api/dictation/progress/route"));
  });

  beforeEach(() => {
    resetRateLimitBuckets();
    invalidateFileReadGrantCache();
    invalidateSiteSettingsCache();
    mockedSessionCookieValue = undefined;
  });

  afterAll(async () => {
    mockedSessionCookieValue = undefined;
    if (originalPhononPythonBin === undefined) {
      delete process.env.PHONON_PYTHON_BIN;
    } else {
      process.env.PHONON_PYTHON_BIN = originalPhononPythonBin;
    }
    await testPrisma?.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns 400 (never 500) on all 4 multipart routes for application/json and corrupt multipart bodies", async () => {
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-multipart@test.local",
        name: "Multipart Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });

    const routes: Array<{
      name: string;
      url: string;
      handler: (request: Request) => Promise<Response>;
    }> = [
      {
        name: "POST /api/files/upload",
        url: "http://localhost/api/files/upload",
        handler: filesUploadHandler,
      },
      {
        name: "POST /api/materials",
        url: "http://localhost/api/materials",
        handler: materialsPostHandler,
      },
      {
        name: "POST /api/profile/avatar",
        url: "http://localhost/api/profile/avatar",
        handler: avatarPostHandler,
      },
      {
        name: "POST /api/vocab/shadowing/check",
        url: "http://localhost/api/vocab/shadowing/check",
        handler: shadowingCheckHandler,
      },
    ];

    for (const route of routes) {
      // 1) Non-multipart Content-Type: application/json
      const jsonRes = await asUser(teacher.id, () =>
        route.handler(
          new Request(route.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file: "not-multipart", targetText: "hello" }),
          }),
        ),
      );
      expect(jsonRes.status, `${route.name} (application/json)`).toBe(400);
      const jsonBody = (await jsonRes.json()) as { error?: string };
      expect(jsonBody.error, `${route.name} (application/json)`).toMatch(
        /invalid multipart form data/i,
      );

      // 2) Corrupt multipart header (missing boundary)
      const missingBoundaryRes = await asUser(teacher.id, () =>
        route.handler(
          new Request(route.url, {
            method: "POST",
            headers: { "Content-Type": "multipart/form-data" },
            body: '--broken\r\nContent-Disposition: form-data; name="file"\r\n\r\ngarbage',
          }),
        ),
      );
      expect(missingBoundaryRes.status, `${route.name} (missing boundary)`).toBe(400);
      const missingBoundaryBody = (await missingBoundaryRes.json()) as { error?: string };
      expect(missingBoundaryBody.error, `${route.name} (missing boundary)`).toMatch(
        /invalid multipart form data/i,
      );

      // 3) Corrupt multipart body (boundary declared, truncated / malformed payload)
      const truncatedRes = await asUser(teacher.id, () =>
        route.handler(
          new Request(route.url, {
            method: "POST",
            headers: { "Content-Type": "multipart/form-data; boundary=----CorruptBoundary" },
            body: '------CorruptBoundary\r\nContent-Disposition: form-data; name="file"; filename="bad.bin"\r\n\r\nunterminated-stream',
          }),
        ),
      );
      expect(truncatedRes.status, `${route.name} (truncated multipart)`).toBe(400);
      const truncatedBody = (await truncatedRes.json()) as { error?: string };
      expect(truncatedBody.error, `${route.name} (truncated multipart)`).toMatch(
        /invalid multipart form data/i,
      );
    }
  });

  it("validates GET /api/sessions date bounds (invalid date -> 400, from > to -> 400, valid ISO range -> 200)", async () => {
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-sessions@test.local",
        name: "Sessions Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const cls = await testPrisma.classroom.create({
      data: {
        title: "Schedule Class",
        teacherId: teacher.id,
        joinCode: "SCHED01",
      },
    });
    const inRangeSession = await testPrisma.classroomSession.create({
      data: {
        classroomId: cls.id,
        creatorId: teacher.id,
        title: "February Speaking Workshop",
        startsAt: new Date("2027-02-15T10:00:00.000Z"),
        endsAt: new Date("2027-02-15T11:30:00.000Z"),
      },
    });
    await testPrisma.classroomSession.create({
      data: {
        classroomId: cls.id,
        creatorId: teacher.id,
        title: "June Out-Of-Range Workshop",
        startsAt: new Date("2027-06-15T10:00:00.000Z"),
        endsAt: new Date("2027-06-15T11:30:00.000Z"),
      },
    });

    // Invalid date string -> 400
    const badFromRes = await asUser(teacher.id, () =>
      sessionsGetHandler(new Request("http://localhost/api/sessions?from=not-a-date")),
    );
    expect(badFromRes.status).toBe(400);

    const badToRes = await asUser(teacher.id, () =>
      sessionsGetHandler(new Request("http://localhost/api/sessions?to=not-a-date")),
    );
    expect(badToRes.status).toBe(400);

    // Inverted range (from > to) -> 400
    const invertedRes = await asUser(teacher.id, () =>
      sessionsGetHandler(
        new Request("http://localhost/api/sessions?from=2027-05-01&to=2027-01-01"),
      ),
    );
    expect(invertedRes.status).toBe(400);

    // Valid ISO range -> 200 with only in-range session
    const validRes = await asUser(teacher.id, () =>
      sessionsGetHandler(
        new Request(
          "http://localhost/api/sessions?from=2027-01-01T00:00:00.000Z&to=2027-05-01T23:59:59.999Z",
        ),
      ),
    );
    expect(validRes.status).toBe(200);
    const validBody = (await validRes.json()) as {
      sessions: Array<{ id: string; title: string }>;
    };
    expect(validBody.sessions.map((s) => s.id)).toEqual([inRangeSession.id]);
  });

  it("caps overlong q (> 120 chars) and finds exact LIKE wildcard matches ('50%', 'task_1') without wildcard exhaustion", async () => {
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-search@test.local",
        name: "Search Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });

    const exact120Prefix = `LongQueryPrefix_${"a".repeat(104)}`;
    expect(exact120Prefix.length).toBe(120);
    const overlongQuery = `${exact120Prefix}_EXTRA_TAIL_PAST_120_${"z".repeat(80)}`;
    expect(overlongQuery.length).toBeGreaterThan(200);

    const longMatchTest = await testPrisma.ieltsTest.create({
      data: {
        authorId: teacher.id,
        title: exact120Prefix,
        status: "PUBLISHED",
        audienceScope: "ALL",
      },
    });

    // Seed older exact wildcard targets plus 30 newer distractors (> ASCII_FETCH_LIMIT = 25)
    // that SQLite LIKE '%50%%' or '%task_1%' would match if LIKE wildcards were not bypassed.
    const olderDate = new Date("2025-01-01T00:00:00.000Z");
    const newerDate = new Date("2026-06-01T00:00:00.000Z");

    const percentTarget = await testPrisma.ieltsTest.create({
      data: {
        authorId: teacher.id,
        title: "Listening Speed 50% Drill",
        status: "PUBLISHED",
        audienceScope: "ALL",
        createdAt: olderDate,
      },
    });
    await testPrisma.ieltsTest.createMany({
      data: Array.from({ length: 30 }, (_, idx) => ({
        authorId: teacher.id,
        title: `Listening Band 50${idx} Distractor`,
        status: "PUBLISHED",
        audienceScope: "ALL",
        createdAt: new Date(newerDate.getTime() + idx * 1000),
      })),
    });

    const underscoreTarget = await testPrisma.exercise.create({
      data: {
        authorId: teacher.id,
        title: "Academic Writing task_1 Practice",
        status: "PUBLISHED",
        createdAt: olderDate,
        updatedAt: olderDate,
      },
    });
    await testPrisma.exercise.createMany({
      data: Array.from({ length: 30 }, (_, idx) => ({
        authorId: teacher.id,
        title: `Academic Writing task${String.fromCharCode(65 + (idx % 26))}1 Distractor ${idx}`,
        status: "PUBLISHED",
        createdAt: new Date(newerDate.getTime() + idx * 1000),
        updatedAt: new Date(newerDate.getTime() + idx * 1000),
      })),
    });

    // 1) Overlong q (> 120 chars) is safely capped to 120 chars without 500
    const longRes = await asUser(teacher.id, () =>
      searchGetHandler(
        new Request(`http://localhost/api/search?q=${encodeURIComponent(overlongQuery)}`),
      ),
    );
    expect(longRes.status).toBe(200);
    const longBody = (await longRes.json()) as {
      ieltsTests: Array<{ id: string; title: string }>;
    };
    expect(longBody.ieltsTests.map((t) => t.id)).toEqual([longMatchTest.id]);

    // 2) Literal "%" query finds exact "50%" test despite 30 newer "50*" distractors
    const percentRes = await asUser(teacher.id, () =>
      searchGetHandler(new Request(`http://localhost/api/search?q=${encodeURIComponent("50%")}`)),
    );
    expect(percentRes.status).toBe(200);
    const percentBody = (await percentRes.json()) as {
      ieltsTests: Array<{ id: string; title: string }>;
    };
    expect(percentBody.ieltsTests.map((t) => t.id)).toEqual([percentTarget.id]);

    // 3) Literal "_" query finds exact "task_1" exercise despite 30 newer "task?1" distractors
    const underscoreRes = await asUser(teacher.id, () =>
      searchGetHandler(
        new Request(`http://localhost/api/search?q=${encodeURIComponent("task_1")}`),
      ),
    );
    expect(underscoreRes.status).toBe(200);
    const underscoreBody = (await underscoreRes.json()) as {
      exercises: Array<{ id: string; title: string }>;
    };
    expect(underscoreBody.exercises.map((e) => e.id)).toEqual([underscoreTarget.id]);
  });

  it("guards POST /api/dictation/progress against active IELTS EXAM attempts (403), mismatched references (400), and atomically tracks best score", async () => {
    const teacher = await testPrisma.user.create({
      data: {
        email: "teacher-dictation@test.local",
        name: "Dictation Teacher",
        passwordHash: "hash",
        role: "TEACHER",
      },
    });
    const student = await testPrisma.user.create({
      data: {
        email: "student-dictation@test.local",
        name: "Dictation Student",
        passwordHash: "hash",
        role: "STUDENT",
        ieltsAccessEnabled: true,
      },
    });

    const makeAudioAsset = (key: string) =>
      testPrisma.fileAsset.create({
        data: {
          uploaderId: teacher.id,
          category: "AUDIO",
          originalName: `${key}.mp3`,
          storageKey: `audio/${key}.mp3`,
          mimeType: "audio/mpeg",
          sizeBytes: 2048,
        },
      });

    const examAudio = await makeAudioAsset("ielts-exam-listening");
    const otherIeltsAudio = await makeAudioAsset("ielts-other-listening");
    const materialAudioA = await makeAudioAsset("material-dictation-a");
    const materialAudioB = await makeAudioAsset("material-dictation-b");

    const examTest = await testPrisma.ieltsTest.create({
      data: {
        authorId: teacher.id,
        title: "Exam Listening Mock",
        status: "PUBLISHED",
        audienceScope: "ALL",
        sections: {
          create: {
            skill: "LISTENING",
            orderIndex: 0,
            durationSec: 1800,
            audioFileId: examAudio.id,
          },
        },
      },
    });
    const otherIeltsTest = await testPrisma.ieltsTest.create({
      data: {
        authorId: teacher.id,
        title: "Other Listening Mock",
        status: "PUBLISHED",
        audienceScope: "ALL",
        sections: {
          create: {
            skill: "LISTENING",
            orderIndex: 0,
            durationSec: 1800,
            audioFileId: otherIeltsAudio.id,
          },
        },
      },
    });

    const materialA = await testPrisma.learningMaterial.create({
      data: {
        title: "Podcast A",
        kind: "AUDIO",
        visibility: "ALL",
        uploaderId: teacher.id,
        fileAssetId: materialAudioA.id,
      },
    });
    const materialB = await testPrisma.learningMaterial.create({
      data: {
        title: "Podcast B",
        kind: "AUDIO",
        visibility: "ALL",
        uploaderId: teacher.id,
        fileAssetId: materialAudioB.id,
      },
    });

    // Active IN_PROGRESS IELTS EXAM attempt blocks dictation progress with 403
    const activeExamAttempt = await testPrisma.ieltsAttempt.create({
      data: {
        testId: examTest.id,
        studentId: student.id,
        mode: "EXAM",
        status: "IN_PROGRESS",
      },
    });

    const blockedRes = await asUser(student.id, () =>
      dictationProgressHandler(
        new Request("http://localhost/api/dictation/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileAssetId: examAudio.id,
            ieltsTestId: examTest.id,
            completedSegments: 3,
            totalSegments: 10,
            avgAccuracy: 88,
          }),
        }),
      ),
    );
    expect(blockedRes.status).toBe(403);
    expect(
      await testPrisma.dictationAttempt.findUnique({
        where: { userId_fileAssetId: { userId: student.id, fileAssetId: examAudio.id } },
      }),
    ).toBeNull();

    // Once the exam attempt is submitted, exam block lifts
    await testPrisma.ieltsAttempt.update({
      where: { id: activeExamAttempt.id },
      data: { status: "SUBMITTED" },
    });

    // Mismatched ieltsTestId for fileAssetId -> 400
    const badIeltsRefRes = await asUser(student.id, () =>
      dictationProgressHandler(
        new Request("http://localhost/api/dictation/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileAssetId: examAudio.id,
            ieltsTestId: otherIeltsTest.id,
            completedSegments: 2,
            totalSegments: 10,
            avgAccuracy: 80,
          }),
        }),
      ),
    );
    expect(badIeltsRefRes.status).toBe(400);

    // Mismatched materialId for fileAssetId -> 400
    const badMaterialRefRes = await asUser(student.id, () =>
      dictationProgressHandler(
        new Request("http://localhost/api/dictation/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileAssetId: materialAudioA.id,
            materialId: materialB.id,
            completedSegments: 2,
            totalSegments: 10,
            avgAccuracy: 80,
          }),
        }),
      ),
    );
    expect(badMaterialRefRes.status).toBe(400);

    // Valid create -> creates row with rounded avgAccuracy and bestAccuracy
    const createRes = await asUser(student.id, () =>
      dictationProgressHandler(
        new Request("http://localhost/api/dictation/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileAssetId: materialAudioA.id,
            materialId: materialA.id,
            title: "Podcast A",
            completedSegments: 4,
            totalSegments: 10,
            perfectSegments: 2,
            avgAccuracy: 82.46,
            sessionFinished: false,
          }),
        }),
      ),
    );
    expect(createRes.status).toBe(200);
    const createdBody = (await createRes.json()) as {
      attempt: {
        id: string;
        fileAssetId: string;
        completedSegments: number;
        totalSegments: number;
        avgAccuracy: number;
        bestAccuracy: number;
        attemptsCount: number;
        completedAt: string | null;
      };
    };
    expect(createdBody.attempt).toMatchObject({
      fileAssetId: materialAudioA.id,
      completedSegments: 4,
      totalSegments: 10,
      avgAccuracy: 82.5,
      bestAccuracy: 82.5,
      attemptsCount: 1,
      completedAt: null,
    });

    // Lower accuracy update preserves higher bestAccuracy and max completedSegments, increments attemptsCount
    const lowerRes = await asUser(student.id, () =>
      dictationProgressHandler(
        new Request("http://localhost/api/dictation/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileAssetId: materialAudioA.id,
            materialId: materialA.id,
            completedSegments: 2,
            totalSegments: 10,
            perfectSegments: 1,
            avgAccuracy: 70.1,
            sessionFinished: true,
          }),
        }),
      ),
    );
    expect(lowerRes.status).toBe(200);
    const lowerBody = (await lowerRes.json()) as { attempt: typeof createdBody.attempt };
    expect(lowerBody.attempt).toMatchObject({
      completedSegments: 4,
      avgAccuracy: 70.1,
      bestAccuracy: 82.5,
      attemptsCount: 2,
      completedAt: null,
    });

    // Higher accuracy completing all segments upgrades bestAccuracy and sets completedAt
    const higherRes = await asUser(student.id, () =>
      dictationProgressHandler(
        new Request("http://localhost/api/dictation/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileAssetId: materialAudioA.id,
            materialId: materialA.id,
            completedSegments: 10,
            totalSegments: 10,
            perfectSegments: 9,
            avgAccuracy: 94.2,
            sessionFinished: true,
          }),
        }),
      ),
    );
    expect(higherRes.status).toBe(200);
    const higherBody = (await higherRes.json()) as { attempt: typeof createdBody.attempt };
    expect(higherBody.attempt).toMatchObject({
      completedSegments: 10,
      totalSegments: 10,
      avgAccuracy: 94.2,
      bestAccuracy: 94.2,
      attemptsCount: 3,
    });
    expect(higherBody.attempt.completedAt).toBeTruthy();

    // Concurrent initial saves on a fresh fileAsset atomically converge to 1 row with max bestAccuracy
    const [conc1, conc2] = await asUser(student.id, () =>
      Promise.all([
        dictationProgressHandler(
          new Request("http://localhost/api/dictation/progress", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fileAssetId: materialAudioB.id,
              materialId: materialB.id,
              completedSegments: 5,
              totalSegments: 10,
              avgAccuracy: 76.0,
            }),
          }),
        ),
        dictationProgressHandler(
          new Request("http://localhost/api/dictation/progress", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fileAssetId: materialAudioB.id,
              materialId: materialB.id,
              completedSegments: 8,
              totalSegments: 10,
              avgAccuracy: 91.5,
            }),
          }),
        ),
      ]),
    );
    expect(conc1.status).toBe(200);
    expect(conc2.status).toBe(200);

    const rowsB = await testPrisma.dictationAttempt.findMany({
      where: { userId: student.id, fileAssetId: materialAudioB.id },
    });
    expect(rowsB).toHaveLength(1);
    expect(rowsB[0].bestAccuracy).toBe(91.5);
    expect(rowsB[0].completedSegments).toBe(8);
  });
});

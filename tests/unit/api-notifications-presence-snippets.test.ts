import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";

vi.mock("server-only", () => ({}));

const cookieJar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value ? { name, value } : undefined;
    },
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      if (value === "" || options?.maxAge === 0) {
        cookieJar.delete(name);
      } else {
        cookieJar.set(name, value);
      }
    },
    delete: (name: string) => {
      cookieJar.delete(name);
    },
  }),
}));

// Isolated temporary SQLite DB for notifications, presence & snippets tests (never touches data/vibelms.db).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-api-nps-"));
const tmpDbPath = path.join(tmpDir, "test.db");
const tmpDbUrl = `file:${tmpDbPath.replace(/\\/g, "/")}`;
const savedDatabaseUrl = process.env.DATABASE_URL;

function applyAllMigrations(dbFile: string) {
  const sqlite = new Database(dbFile);
  sqlite.pragma("synchronous = OFF");
  sqlite.pragma("journal_mode = MEMORY");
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

function clearHeartbeatThrottleMap() {
  const g = globalThis as typeof globalThis & {
    __vibeHeartbeatThrottle?: Map<string, number>;
  };
  g.__vibeHeartbeatThrottle?.clear();
}

describe("Notifications, Presence Heartbeat & Grading Snippets API route handlers", () => {
  let testPrisma: PrismaClient;

  let notificationsGet: typeof import("@/app/api/notifications/route").GET;
  let notificationsPatch: typeof import("@/app/api/notifications/route").PATCH;
  let heartbeatPost: typeof import("@/app/api/presence/heartbeat/route").POST;
  let snippetsGet: typeof import("@/app/api/grading/snippets/route").GET;
  let snippetsPost: typeof import("@/app/api/grading/snippets/route").POST;
  let snippetDelete: typeof import("@/app/api/grading/snippets/[snippetId]/route").DELETE;

  let SESSION_COOKIE_NAME: string;
  let createSession: typeof import("@/lib/auth/session").createSession;

  async function signInAs(userId: string) {
    const { token } = await createSession(userId);
    cookieJar.set(SESSION_COOKIE_NAME, token);
  }

  beforeAll(async () => {
    applyAllMigrations(tmpDbPath);
    process.env.DATABASE_URL = tmpDbUrl;

    const adapter = new PrismaBetterSqlite3({ url: tmpDbUrl });
    testPrisma = new PrismaClient({ adapter });

    const g = globalThis as unknown as { prisma?: PrismaClient };
    g.prisma = testPrisma;

    const { ensureSqlitePragmas } = await import("@/lib/db");
    await ensureSqlitePragmas(testPrisma);

    ({ GET: notificationsGet, PATCH: notificationsPatch } = await import(
      "@/app/api/notifications/route"
    ));
    ({ POST: heartbeatPost } = await import("@/app/api/presence/heartbeat/route"));
    ({ GET: snippetsGet, POST: snippetsPost } = await import("@/app/api/grading/snippets/route"));
    ({ DELETE: snippetDelete } = await import("@/app/api/grading/snippets/[snippetId]/route"));
    ({ SESSION_COOKIE_NAME, createSession } = await import("@/lib/auth/session"));
  });

  beforeEach(() => {
    cookieJar.clear();
    clearHeartbeatThrottleMap();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    clearHeartbeatThrottleMap();
    await testPrisma?.$disconnect();
    const g = globalThis as unknown as { prisma?: PrismaClient };
    if (g.prisma === testPrisma) {
      g.prisma = undefined;
    }
    if (savedDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = savedDatabaseUrl;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("GET & PATCH /api/notifications", () => {
    it("rejects unauthenticated requests with 401", async () => {
      expect((await notificationsGet()).status).toBe(401);
      expect(
        (
          await notificationsPatch(
            new Request("http://localhost:3000/api/notifications", { method: "PATCH" }),
          )
        ).status,
      ).toBe(401);
    });

    it("returns 400 on malformed JSON or invalid payloads without touching unread notifications", async () => {
      const user = await testPrisma.user.create({
        data: {
          email: "notif-invalid@test.local",
          name: "Notif Invalid User",
          passwordHash: "hash",
          role: "STUDENT",
          emailVerifiedAt: new Date(),
        },
      });
      const n1 = await testPrisma.notification.create({
        data: { userId: user.id, type: "INFO", title: "Unread 1", body: "Body 1", href: "/dashboard" },
      });
      const n2 = await testPrisma.notification.create({
        data: { userId: user.id, type: "INFO", title: "Unread 2", body: "Body 2", href: "/dashboard" },
      });

      await signInAs(user.id);

      const badPayloads = [
        "{bad",
        JSON.stringify({ id: 123 }),
        JSON.stringify({ extra: 1 }),
        JSON.stringify({ id: "   " }),
        JSON.stringify([n1.id]),
      ];

      for (const raw of badPayloads) {
        const res = await notificationsPatch(
          new Request("http://localhost:3000/api/notifications", {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: raw,
          }),
        );
        expect(res.status).toBe(400);
      }

      // Every unread notification must remain 100% untouched.
      const rows = await testPrisma.notification.findMany({
        where: { id: { in: [n1.id, n2.id] } },
        select: { id: true, readAt: true },
      });
      expect(rows).toHaveLength(2);
      expect(rows.every((r) => r.readAt === null)).toBe(true);
    });

    it("marks a single notification read by { id } without touching others, and marks all on empty body while leaving other users untouched", async () => {
      const userA = await testPrisma.user.create({
        data: {
          email: "notif-a@test.local",
          name: "User A",
          passwordHash: "hash",
          role: "STUDENT",
          emailVerifiedAt: new Date(),
        },
      });
      const userB = await testPrisma.user.create({
        data: {
          email: "notif-b@test.local",
          name: "User B",
          passwordHash: "hash",
          role: "STUDENT",
          emailVerifiedAt: new Date(),
        },
      });

      const a1 = await testPrisma.notification.create({
        data: { userId: userA.id, type: "ASSIGNMENT", title: "A1", body: "First", href: "/exercises" },
      });
      const a2 = await testPrisma.notification.create({
        data: { userId: userA.id, type: "ASSIGNMENT", title: "A2", body: "Second", href: "/exercises" },
      });
      const a3 = await testPrisma.notification.create({
        data: { userId: userA.id, type: "ASSIGNMENT", title: "A3", body: "Third", href: "/exercises" },
      });
      const b1 = await testPrisma.notification.create({
        data: { userId: userB.id, type: "ASSIGNMENT", title: "B1", body: "Other user", href: "/exercises" },
      });

      await signInAs(userA.id);

      // GET lists only User A's notifications with accurate unreadCount.
      const initialGet = await notificationsGet();
      expect(initialGet.status).toBe(200);
      const initialBody = (await initialGet.json()) as {
        notifications: Array<{ id: string; readAt: string | null }>;
        unreadCount: number;
      };
      expect(initialBody.unreadCount).toBe(3);
      expect(initialBody.notifications.map((n) => n.id).sort()).toEqual(
        [a1.id, a2.id, a3.id].sort(),
      );

      // PATCH with valid { id: a1.id } marks ONLY a1 read.
      const singleRes = await notificationsPatch(
        new Request("http://localhost:3000/api/notifications", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: a1.id }),
        }),
      );
      expect(singleRes.status).toBe(200);
      expect(await singleRes.json()).toEqual({ ok: true });

      const afterSingle = await testPrisma.notification.findMany({
        where: { id: { in: [a1.id, a2.id, a3.id, b1.id] } },
        select: { id: true, readAt: true },
      });
      const byIdAfterSingle = new Map(afterSingle.map((r) => [r.id, r.readAt]));
      expect(byIdAfterSingle.get(a1.id)).toBeInstanceOf(Date);
      expect(byIdAfterSingle.get(a2.id)).toBeNull();
      expect(byIdAfterSingle.get(a3.id)).toBeNull();
      expect(byIdAfterSingle.get(b1.id)).toBeNull();

      // PATCH with another user's notification { id: b1.id } cannot mark b1 read.
      const crossUserRes = await notificationsPatch(
        new Request("http://localhost:3000/api/notifications", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: b1.id }),
        }),
      );
      expect(crossUserRes.status).toBe(200);
      expect(
        (await testPrisma.notification.findUniqueOrThrow({ where: { id: b1.id } })).readAt,
      ).toBeNull();

      // PATCH with empty body marks all remaining unread notifications for User A, leaving User B untouched.
      const markAllRes = await notificationsPatch(
        new Request("http://localhost:3000/api/notifications", { method: "PATCH" }),
      );
      expect(markAllRes.status).toBe(200);
      expect(await markAllRes.json()).toEqual({ ok: true });

      const finalGet = await notificationsGet();
      const finalBody = (await finalGet.json()) as { unreadCount: number };
      expect(finalBody.unreadCount).toBe(0);

      expect(
        await testPrisma.notification.count({ where: { userId: userA.id, readAt: null } }),
      ).toBe(0);
      expect(
        (await testPrisma.notification.findUniqueOrThrow({ where: { id: b1.id } })).readAt,
      ).toBeNull();
    });
  });

  describe("POST /api/presence/heartbeat", () => {
    it("returns 401 when unauthenticated", async () => {
      const res = await heartbeatPost();
      expect(res.status).toBe(401);
    });

    it("updates lastSeenAt on first call and throttles immediate second call in memory without DB write", async () => {
      const user = await testPrisma.user.create({
        data: {
          email: "heartbeat-user@test.local",
          name: "Heartbeat Learner",
          passwordHash: "hash",
          role: "STUDENT",
          emailVerifiedAt: new Date(),
          lastSeenAt: null,
        },
      });
      await signInAs(user.id);

      const firstRes = await heartbeatPost();
      expect(firstRes.status).toBe(200);
      const firstBody = (await firstRes.json()) as {
        ok: boolean;
        lastSeenAt?: string;
        throttled?: boolean;
      };
      expect(firstBody.ok).toBe(true);
      expect(firstBody.throttled).toBeUndefined();
      expect(firstBody.lastSeenAt).toBeTruthy();

      const afterFirst = await testPrisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { lastSeenAt: true },
      });
      expect(afterFirst.lastSeenAt).toBeInstanceOf(Date);
      expect(afterFirst.lastSeenAt!.toISOString()).toBe(firstBody.lastSeenAt);

      // Immediate second call must hit the in-memory throttle without querying/updating SQLite.
      const updateSpy = vi.spyOn(testPrisma.user, "updateMany");
      const secondRes = await heartbeatPost();
      expect(secondRes.status).toBe(200);
      expect(await secondRes.json()).toEqual({ ok: true, throttled: true });
      expect(updateSpy).not.toHaveBeenCalled();

      const afterSecond = await testPrisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { lastSeenAt: true },
      });
      expect(afterSecond.lastSeenAt!.getTime()).toBe(afterFirst.lastSeenAt!.getTime());
    });
  });

  describe("GET/POST /api/grading/snippets & DELETE /api/grading/snippets/[snippetId]", () => {
    it("enforces teacher ownership, returns 400 on malformed JSON, and returns 404 (not 500) on repeat delete", async () => {
      const teacherA = await testPrisma.user.create({
        data: {
          email: "snippet-teacher-a@test.local",
          name: "Teacher A",
          passwordHash: "hash",
          role: "TEACHER",
          emailVerifiedAt: new Date(),
        },
      });
      const teacherB = await testPrisma.user.create({
        data: {
          email: "snippet-teacher-b@test.local",
          name: "Teacher B",
          passwordHash: "hash",
          role: "TEACHER",
          emailVerifiedAt: new Date(),
        },
      });
      const student = await testPrisma.user.create({
        data: {
          email: "snippet-student@test.local",
          name: "Student",
          passwordHash: "hash",
          role: "STUDENT",
          emailVerifiedAt: new Date(),
        },
      });

      // Student cannot access grading snippets.
      await signInAs(student.id);
      expect((await snippetsGet()).status).toBe(403);

      // Teacher A: malformed JSON -> 400.
      await signInAs(teacherA.id);
      const malformedRes = await snippetsPost(
        new Request("http://localhost:3000/api/grading/snippets", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{bad json",
        }),
      );
      expect(malformedRes.status).toBe(400);

      // Teacher A creates a snippet -> 201.
      const createRes = await snippetsPost(
        new Request("http://localhost:3000/api/grading/snippets", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: "Subject-Verb Agreement",
            category: "GRAMMAR",
            comment: "Ensure singular subjects take singular verbs.",
            suggestion: "Change 'have' to 'has'.",
          }),
        }),
      );
      expect(createRes.status).toBe(201);
      const createdBody = (await createRes.json()) as {
        snippet: {
          id: string;
          title: string;
          category: string;
          comment: string;
          suggestion: string | null;
        };
      };
      expect(createdBody.snippet).toMatchObject({
        title: "Subject-Verb Agreement",
        category: "GRAMMAR",
        comment: "Ensure singular subjects take singular verbs.",
        suggestion: "Change 'have' to 'has'.",
      });
      const snippetId = createdBody.snippet.id;

      // Teacher A lists own snippets -> 200 containing the new snippet.
      const listARes = await snippetsGet();
      expect(listARes.status).toBe(200);
      const listABody = (await listARes.json()) as { snippets: Array<{ id: string }> };
      expect(listABody.snippets.map((s) => s.id)).toEqual([snippetId]);

      // Teacher B does not see Teacher A's snippet and cannot delete it (404).
      await signInAs(teacherB.id);
      const listBRes = await snippetsGet();
      expect(listBRes.status).toBe(200);
      expect(((await listBRes.json()) as { snippets: unknown[] }).snippets).toEqual([]);

      const foreignDeleteRes = await snippetDelete(
        new Request(`http://localhost:3000/api/grading/snippets/${snippetId}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ snippetId }) },
      );
      expect(foreignDeleteRes.status).toBe(404);
      expect(
        await testPrisma.feedbackSnippet.findUnique({ where: { id: snippetId } }),
      ).not.toBeNull();

      // Owner Teacher A deletes snippet -> 200.
      await signInAs(teacherA.id);
      const ownerDeleteRes = await snippetDelete(
        new Request(`http://localhost:3000/api/grading/snippets/${snippetId}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ snippetId }) },
      );
      expect(ownerDeleteRes.status).toBe(200);
      expect(await ownerDeleteRes.json()).toEqual({ ok: true });
      expect(
        await testPrisma.feedbackSnippet.findUnique({ where: { id: snippetId } }),
      ).toBeNull();

      // Immediate second delete returns 404 (never 500).
      const secondDeleteRes = await snippetDelete(
        new Request(`http://localhost:3000/api/grading/snippets/${snippetId}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ snippetId }) },
      );
      expect(secondDeleteRes.status).toBe(404);
    });
  });
});

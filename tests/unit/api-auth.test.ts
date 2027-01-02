import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";

vi.mock("server-only", () => ({}));

const cookieJar = new Map<string, string>();
const cookieSetHistory: Array<{
  name: string;
  value: string;
  options?: Record<string, unknown>;
}> = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value ? { name, value } : undefined;
    },
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      cookieSetHistory.push({ name, value, options });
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

type SendMailParams = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

let smtpConfiguredMock = true;
const sendMailMock = vi.fn<
  (params: SendMailParams) => Promise<{ delivered: boolean; mode: "smtp" | "console" }>
>();

vi.mock("@/lib/email/mailer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email/mailer")>();
  return {
    ...actual,
    isSmtpConfigured: () => smtpConfiguredMock,
    sendMail: (params: SendMailParams) => sendMailMock(params),
  };
});

// Keep real bcrypt hashing/verification while lowering salt cost in route-handler tests
// so the entire auth test suite runs comfortably under 1s even under parallel vitest load.
vi.mock("@/lib/auth/password", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/password")>();
  return {
    ...actual,
    hashPassword: (password: string) => bcrypt.hash(password, 4),
  };
});

// Isolated temporary SQLite DB for auth route-handler tests (never touches data/vibelms.db).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-api-auth-"));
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

function jsonRequest(url: string, body: unknown, headers?: Record<string, string>): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function rawRequest(url: string, rawBody: string, headers?: Record<string, string>): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: rawBody,
  });
}

describe("Auth API route handlers (isolated SQLite integration)", () => {
  let testPrisma: PrismaClient;
  let defaultPasswordHash: string;

  let setupPost: typeof import("@/app/api/auth/setup/route").POST;
  let registerPost: typeof import("@/app/api/auth/register/route").POST;
  let loginPost: typeof import("@/app/api/auth/login/route").POST;
  let meGet: typeof import("@/app/api/auth/me/route").GET;
  let logoutPost: typeof import("@/app/api/auth/logout/route").POST;
  let resendVerificationPost: typeof import("@/app/api/auth/resend-verification/route").POST;
  let verifyEmailPost: typeof import("@/app/api/auth/verify-email/route").POST;
  let forgotPasswordPost: typeof import("@/app/api/auth/forgot-password/route").POST;
  let resetPasswordPost: typeof import("@/app/api/auth/reset-password/route").POST;

  let SESSION_COOKIE_NAME: string;
  let createSession: typeof import("@/lib/auth/session").createSession;
  let verifyPassword: typeof import("@/lib/auth/password").verifyPassword;
  let issueAuthToken: typeof import("@/lib/auth/tokens").issueAuthToken;
  let resetRateLimitBuckets: typeof import("@/lib/security/rate-limit").resetRateLimitBuckets;
  let invalidateSiteSettingsCache: typeof import("@/lib/settings/site-settings").invalidateSiteSettingsCache;
  let updateSiteSettings: typeof import("@/lib/settings/site-settings").updateSiteSettings;

  beforeAll(async () => {
    applyAllMigrations(tmpDbPath);
    process.env.DATABASE_URL = tmpDbUrl;

    const adapter = new PrismaBetterSqlite3({ url: tmpDbUrl });
    testPrisma = new PrismaClient({ adapter });

    const g = globalThis as unknown as { prisma?: PrismaClient };
    g.prisma = testPrisma;

    const { ensureSqlitePragmas } = await import("@/lib/db");
    await ensureSqlitePragmas(testPrisma);

    ({ POST: setupPost } = await import("@/app/api/auth/setup/route"));
    ({ POST: registerPost } = await import("@/app/api/auth/register/route"));
    ({ POST: loginPost } = await import("@/app/api/auth/login/route"));
    ({ GET: meGet } = await import("@/app/api/auth/me/route"));
    ({ POST: logoutPost } = await import("@/app/api/auth/logout/route"));
    ({ POST: resendVerificationPost } = await import("@/app/api/auth/resend-verification/route"));
    ({ POST: verifyEmailPost } = await import("@/app/api/auth/verify-email/route"));
    ({ POST: forgotPasswordPost } = await import("@/app/api/auth/forgot-password/route"));
    ({ POST: resetPasswordPost } = await import("@/app/api/auth/reset-password/route"));

    ({ SESSION_COOKIE_NAME, createSession } = await import("@/lib/auth/session"));
    ({ verifyPassword } = await import("@/lib/auth/password"));
    ({ issueAuthToken } = await import("@/lib/auth/tokens"));
    ({ resetRateLimitBuckets } = await import("@/lib/security/rate-limit"));
    ({ invalidateSiteSettingsCache, updateSiteSettings } = await import(
      "@/lib/settings/site-settings"
    ));

    // Low-cost bcrypt hash strictly for seeded fixture rows; route handlers still hash with full cost 12.
    defaultPasswordHash = bcrypt.hashSync("Password123!", 4);
  });

  beforeEach(() => {
    cookieJar.clear();
    cookieSetHistory.length = 0;
    smtpConfiguredMock = true;
    sendMailMock.mockReset();
    sendMailMock.mockResolvedValue({ delivered: true, mode: "smtp" });
    resetRateLimitBuckets();
    invalidateSiteSettingsCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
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

  describe("POST /api/auth/setup", () => {
    it("returns 400 on malformed JSON before initial setup completes", async () => {
      expect(await testPrisma.user.count()).toBe(0);

      const res = await setupPost(rawRequest("http://localhost:3000/api/auth/setup", "{bad json"));
      expect(res.status).toBe(400);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe("INVALID_BODY");
      expect(await testPrisma.user.count()).toBe(0);
      expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeUndefined();
    });

    it("serializes concurrent first-boot requests so strictly 1 returns 201 and 1 returns 409", async () => {
      expect(await testPrisma.user.count()).toBe(0);

      const reqA = jsonRequest(
        "http://localhost:3000/api/auth/setup",
        {
          name: "First Admin",
          email: "admin-first@test.local",
          password: "AdminPassword123!",
        },
        { "x-real-ip": "10.0.0.1" },
      );
      const reqB = jsonRequest(
        "http://localhost:3000/api/auth/setup",
        {
          name: "Second Admin",
          email: "admin-second@test.local",
          password: "AdminPassword456!",
        },
        { "x-real-ip": "10.0.0.2" },
      );

      const [resA, resB] = await Promise.all([setupPost(reqA), setupPost(reqB)]);
      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const winnerRes = resA.status === 201 ? resA : resB;
      const loserRes = resA.status === 409 ? resA : resB;

      const winnerBody = (await winnerRes.json()) as {
        user: { id: string; email: string; role: string };
      };
      const loserBody = (await loserRes.json()) as { code: string };

      expect(winnerBody.user.role).toBe("ADMIN");
      expect(loserBody.code).toBe("SETUP_ALREADY_COMPLETED");
      expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeTruthy();

      const admins = await testPrisma.user.findMany({
        where: { role: "ADMIN" },
        select: { id: true, email: true, emailVerifiedAt: true },
      });
      expect(admins).toHaveLength(1);
      expect(await testPrisma.user.count()).toBe(1);
      expect(admins[0].email).toBe(winnerBody.user.email);
      expect(admins[0].emailVerifiedAt).not.toBeNull();
    });
  });

  describe("POST /api/auth/register, /login, GET /api/auth/me & POST /api/auth/logout", () => {
    it("blocks self-registration with 403 when allowSelfRegistration is false", async () => {
      await testPrisma.user.create({
        data: {
          email: "teacher-reg@test.local",
          name: "Coach Reg",
          passwordHash: defaultPasswordHash,
          role: "TEACHER",
          teacherCode: "COACH01",
          emailVerifiedAt: new Date(),
        },
      });
      await updateSiteSettings({
        allowSelfRegistration: false,
        emailVerificationMode: "strict",
      });

      const res = await registerPost(
        jsonRequest("http://localhost:3000/api/auth/register", {
          name: "Blocked Student",
          email: "blocked-student@test.local",
          password: "Password123!",
          inviteCode: "COACH01",
        }),
      );

      expect(res.status).toBe(403);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe("SELF_REGISTRATION_DISABLED");
      expect(
        await testPrisma.user.findUnique({ where: { email: "blocked-student@test.local" } }),
      ).toBeNull();
    });

    it("blocks unverified student login with 403 EMAIL_NOT_VERIFIED when strict verification is active", async () => {
      await updateSiteSettings({
        allowSelfRegistration: true,
        emailVerificationMode: "strict",
      });

      const regRes = await registerPost(
        jsonRequest("http://localhost:3000/api/auth/register", {
          name: "Strict Student",
          email: "strict-student@test.local",
          password: "Password123!",
          inviteCode: "COACH01",
        }),
      );

      expect(regRes.status).toBe(201);
      const regBody = (await regRes.json()) as {
        user: { id: string; email: string; role: string };
        requiresEmailVerification: boolean;
        verificationEmailSent: boolean;
      };
      expect(regBody.user.role).toBe("STUDENT");
      expect(regBody.requiresEmailVerification).toBe(true);
      expect(regBody.verificationEmailSent).toBe(true);
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      expect(sendMailMock.mock.calls[0]?.[0].to).toBe("strict-student@test.local");
      // Strict verification must not auto-mint a session cookie on registration.
      expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeUndefined();

      const loginRes = await loginPost(
        jsonRequest("http://localhost:3000/api/auth/login", {
          email: "strict-student@test.local",
          password: "Password123!",
        }),
      );

      expect(loginRes.status).toBe(403);
      const loginBody = (await loginRes.json()) as { code: string; email: string };
      expect(loginBody.code).toBe("EMAIL_NOT_VERIFIED");
      expect(loginBody.email).toBe("strict-student@test.local");
      expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeUndefined();
    });

    it("returns 404 INVALID_INVITE_CODE (not 409 EMAIL_ALREADY_EXISTS) when inviteCode is invalid for an existing email", async () => {
      await updateSiteSettings({ allowSelfRegistration: true });

      await testPrisma.user.create({
        data: {
          email: "existing-enum@test.local",
          name: "Existing Account",
          passwordHash: defaultPasswordHash,
          role: "STUDENT",
          emailVerifiedAt: new Date(),
        },
      });

      const invalidCodeRes = await registerPost(
        jsonRequest("http://localhost:3000/api/auth/register", {
          name: "Probe Attacker",
          email: "existing-enum@test.local",
          password: "Password123!",
          inviteCode: "INVALID-CODE-999",
        }),
      );
      expect(invalidCodeRes.status).toBe(404);
      const invalidCodeBody = (await invalidCodeRes.json()) as { code: string };
      expect(invalidCodeBody.code).toBe("INVALID_INVITE_CODE");

      // With a valid teacher invite code, duplicate email still returns 409 EMAIL_ALREADY_EXISTS.
      const duplicateRes = await registerPost(
        jsonRequest("http://localhost:3000/api/auth/register", {
          name: "Duplicate Student",
          email: "existing-enum@test.local",
          password: "Password123!",
          inviteCode: "COACH01",
        }),
      );
      expect(duplicateRes.status).toBe(409);
      const duplicateBody = (await duplicateRes.json()) as { code: string };
      expect(duplicateBody.code).toBe("EMAIL_ALREADY_EXISTS");
    });

    it("returns 401 on GET /api/auth/me unauthenticated and 200 with user after login", async () => {
      const unauthRes = await meGet();
      expect(unauthRes.status).toBe(401);
      expect(await unauthRes.json()).toEqual({ user: null });

      const verifiedUser = await testPrisma.user.create({
        data: {
          email: "verified-me@test.local",
          name: "Verified Learner",
          passwordHash: defaultPasswordHash,
          role: "STUDENT",
          emailVerifiedAt: new Date(),
        },
      });

      const loginRes = await loginPost(
        jsonRequest("http://localhost:3000/api/auth/login", {
          email: verifiedUser.email,
          password: "Password123!",
        }),
      );
      expect(loginRes.status).toBe(200);
      expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeTruthy();

      const authRes = await meGet();
      expect(authRes.status).toBe(200);
      const authBody = (await authRes.json()) as {
        user: { id: string; email: string; name: string; role: string };
      };
      expect(authBody.user).toMatchObject({
        id: verifiedUser.id,
        email: verifiedUser.email,
        name: "Verified Learner",
        role: "STUDENT",
      });
    });

    it("clears session cookie on POST /api/auth/logout even if DB session deletion throws", async () => {
      const user = await testPrisma.user.create({
        data: {
          email: "logout-user@test.local",
          name: "Logout Learner",
          passwordHash: defaultPasswordHash,
          role: "STUDENT",
          emailVerifiedAt: new Date(),
        },
      });

      // Normal logout removes both DB session and cookie.
      const normalSession = await createSession(user.id);
      cookieJar.set(SESSION_COOKIE_NAME, normalSession.token);

      const normalRes = await logoutPost();
      expect(normalRes.status).toBe(200);
      expect(await normalRes.json()).toEqual({ ok: true });
      expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeUndefined();
      expect(await testPrisma.session.count({ where: { userId: user.id } })).toBe(0);
      expect((await meGet()).status).toBe(401);

      // Simulate DB failure on session deletion: cookie must still be cleared.
      const failingSession = await createSession(user.id);
      cookieJar.set(SESSION_COOKIE_NAME, failingSession.token);
      cookieSetHistory.length = 0;

      const deleteSpy = vi
        .spyOn(testPrisma.session, "deleteMany")
        .mockRejectedValueOnce(new Error("SQLITE_BUSY: database is locked"));

      const failSafeRes = await logoutPost();
      expect(failSafeRes.status).toBe(200);
      expect(await failSafeRes.json()).toEqual({ ok: true });
      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeUndefined();
      expect(cookieSetHistory).toContainEqual(
        expect.objectContaining({
          name: SESSION_COOKIE_NAME,
          value: "",
          options: expect.objectContaining({ maxAge: 0 }),
        }),
      );
      expect((await meGet()).status).toBe(401);
    });
  });

  describe("POST /api/auth/resend-verification, /verify-email, /forgot-password & /reset-password", () => {
    it("returns 400 (not 200) on malformed JSON for POST /api/auth/resend-verification", async () => {
      const unauthRes = await resendVerificationPost(
        rawRequest("http://localhost:3000/api/auth/resend-verification", "{malformed"),
      );

      expect(unauthRes.status).toBe(400);
      const unauthBody = (await unauthRes.json()) as { code: string };
      expect(unauthBody.code).toBe("INVALID_BODY");
      expect(sendMailMock).not.toHaveBeenCalled();

      const unverified = await testPrisma.user.create({
        data: {
          email: "resend-malformed@test.local",
          name: "Malformed Resend",
          passwordHash: defaultPasswordHash,
          role: "STUDENT",
          emailVerifiedAt: null,
        },
      });
      const { token } = await createSession(unverified.id);
      cookieJar.set(SESSION_COOKIE_NAME, token);

      const authRes = await resendVerificationPost(
        rawRequest("http://localhost:3000/api/auth/resend-verification", "{malformed"),
      );
      expect(authRes.status).toBe(400);
      expect(((await authRes.json()) as { code: string }).code).toBe("INVALID_BODY");
      expect(sendMailMock).not.toHaveBeenCalled();
    });

    it("returns 400 INVALID_EMAIL on unauthenticated POST /api/auth/resend-verification with empty body", async () => {
      const res = await resendVerificationPost(
        jsonRequest("http://localhost:3000/api/auth/resend-verification", {}),
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe("INVALID_EMAIL");
      expect(sendMailMock).not.toHaveBeenCalled();
    });

    it("preserves prior valid EMAIL_VERIFY token on SMTP failure and invalidates it only after delivery succeeds", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const student = await testPrisma.user.create({
        data: {
          email: "resend-preserve-prior@test.local",
          name: "Prior Token Student",
          passwordHash: defaultPasswordHash,
          role: "STUDENT",
          emailVerifiedAt: null,
        },
      });
      const prior = await issueAuthToken(student.id, "EMAIL_VERIFY");
      // Backdate prior token past the 60s resend cooldown.
      await testPrisma.authToken.update({
        where: { id: prior.id },
        data: { createdAt: new Date(Date.now() - 120_000) },
      });

      const { token: sessionToken } = await createSession(student.id);
      cookieJar.set(SESSION_COOKIE_NAME, sessionToken);

      sendMailMock.mockRejectedValueOnce(new Error("Temporary SMTP outage"));

      const failedRes = await resendVerificationPost(
        new Request("http://localhost:3000/api/auth/resend-verification", { method: "POST" }),
      );
      expect(failedRes.status).toBe(502);
      expect(((await failedRes.json()) as { code: string }).code).toBe("MAIL_DELIVERY_FAILED");
      expect(consoleErrorSpy).toHaveBeenCalled();

      // Prior token must remain unused so the user's earlier email link/code still works.
      const priorAfterFail = await testPrisma.authToken.findUniqueOrThrow({
        where: { id: prior.id },
        select: { usedAt: true },
      });
      expect(priorAfterFail.usedAt).toBeNull();
      expect(
        await testPrisma.authToken.count({
          where: { userId: student.id, type: "EMAIL_VERIFY", usedAt: null },
        }),
      ).toBe(1);

      // Once SMTP recovers, resend succeeds and marks the prior token as used.
      const retryRes = await resendVerificationPost(
        new Request("http://localhost:3000/api/auth/resend-verification", { method: "POST" }),
      );
      expect(retryRes.status).toBe(200);
      expect(await retryRes.json()).toEqual({ ok: true });

      const priorAfterSuccess = await testPrisma.authToken.findUniqueOrThrow({
        where: { id: prior.id },
        select: { usedAt: true },
      });
      expect(priorAfterSuccess.usedAt).toBeInstanceOf(Date);
      expect(
        await testPrisma.authToken.count({
          where: { userId: student.id, type: "EMAIL_VERIFY", usedAt: null },
        }),
      ).toBe(1);
    });

    it("returns 502 and rolls back AuthToken when sendMail throws, allowing immediate retry without 429 cooldown", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const student = await testPrisma.user.create({
        data: {
          email: "resend-rollback@test.local",
          name: "Rollback Student",
          passwordHash: defaultPasswordHash,
          role: "STUDENT",
          emailVerifiedAt: null,
        },
      });
      const { token: sessionToken } = await createSession(student.id);
      cookieJar.set(SESSION_COOKIE_NAME, sessionToken);

      sendMailMock.mockRejectedValueOnce(new Error("SMTP upstream timeout"));

      const firstRes = await resendVerificationPost(
        new Request("http://localhost:3000/api/auth/resend-verification", { method: "POST" }),
      );
      expect(firstRes.status).toBe(502);
      const firstBody = (await firstRes.json()) as { code: string };
      expect(firstBody.code).toBe("MAIL_DELIVERY_FAILED");
      expect(consoleErrorSpy).toHaveBeenCalled();

      // Newly issued AuthToken must be rolled back so cooldown is not triggered.
      const remainingTokens = await testPrisma.authToken.count({
        where: { userId: student.id, type: "EMAIL_VERIFY" },
      });
      expect(remainingTokens).toBe(0);

      // Immediate retry succeeds with 200 instead of 429 RESEND_COOLDOWN.
      const retryRes = await resendVerificationPost(
        new Request("http://localhost:3000/api/auth/resend-verification", { method: "POST" }),
      );
      expect(retryRes.status).toBe(200);
      expect(await retryRes.json()).toEqual({ ok: true });
      expect(sendMailMock).toHaveBeenCalledTimes(2);
      expect(
        await testPrisma.authToken.count({
          where: { userId: student.id, type: "EMAIL_VERIFY", usedAt: null },
        }),
      ).toBe(1);

      // Subsequent immediate attempt after a successful delivery IS rate-limited by 60s cooldown.
      const cooldownRes = await resendVerificationPost(
        new Request("http://localhost:3000/api/auth/resend-verification", { method: "POST" }),
      );
      expect(cooldownRes.status).toBe(429);
      const cooldownBody = (await cooldownRes.json()) as { code: string };
      expect(cooldownBody.code).toBe("RESEND_COOLDOWN");
      expect(cooldownRes.headers.get("Retry-After")).toBeTruthy();
    });

    it("marks emailVerifiedAt on valid POST /api/auth/verify-email and consumes the token", async () => {
      const student = await testPrisma.user.create({
        data: {
          email: "verify-flow@test.local",
          name: "Verify Flow Student",
          passwordHash: defaultPasswordHash,
          role: "STUDENT",
          emailVerifiedAt: null,
        },
      });
      const { token: sessionToken } = await createSession(student.id);
      cookieJar.set(SESSION_COOKIE_NAME, sessionToken);

      const resendRes = await resendVerificationPost(
        new Request("http://localhost:3000/api/auth/resend-verification", { method: "POST" }),
      );
      expect(resendRes.status).toBe(200);
      expect(sendMailMock).toHaveBeenCalledTimes(1);

      const mailText = sendMailMock.mock.calls[0]?.[0].text ?? "";
      const tokenMatch = mailText.match(/verify-email\?token=([a-f0-9]{64})/);
      expect(tokenMatch?.[1]).toBeTruthy();
      const verifyToken = tokenMatch![1];

      // Click verification link while signed out to exercise unauthenticated verify + auto-sign-in.
      cookieJar.clear();

      const verifyRes = await verifyEmailPost(
        jsonRequest("http://localhost:3000/api/auth/verify-email", { token: verifyToken }),
      );
      expect(verifyRes.status).toBe(200);
      expect(await verifyRes.json()).toEqual({
        ok: true,
        signedIn: true,
        email: student.email,
      });

      const updated = await testPrisma.user.findUniqueOrThrow({
        where: { id: student.id },
        select: { emailVerifiedAt: true },
      });
      expect(updated.emailVerifiedAt).toBeInstanceOf(Date);

      const unusedTokens = await testPrisma.authToken.count({
        where: { userId: student.id, type: "EMAIL_VERIFY", usedAt: null },
      });
      expect(unusedTokens).toBe(0);
      expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeTruthy();
      expect((await meGet()).status).toBe(200);

      // Invalid verification link returns 400.
      cookieJar.clear();
      const invalidRes = await verifyEmailPost(
        jsonRequest("http://localhost:3000/api/auth/verify-email", {
          token: "0".repeat(64),
        }),
      );
      expect(invalidRes.status).toBe(400);
      expect(((await invalidRes.json()) as { code: string }).code).toBe("VERIFY_LINK_INVALID");
    });

    it("atomically updates password and revokes existing sessions & pending tokens on /forgot-password -> /reset-password", async () => {
      const user = await testPrisma.user.create({
        data: {
          email: "reset-flow@test.local",
          name: "Reset Flow User",
          passwordHash: defaultPasswordHash,
          role: "STUDENT",
          emailVerifiedAt: null,
        },
      });

      const [existingSessionA, existingSessionB, pendingVerify] = await Promise.all([
        createSession(user.id),
        createSession(user.id),
        issueAuthToken(user.id, "EMAIL_VERIFY"),
      ]);
      expect(existingSessionA.token).not.toBe(existingSessionB.token);

      const forgotRes = await forgotPasswordPost(
        jsonRequest("http://localhost:3000/api/auth/forgot-password", {
          email: user.email,
        }),
      );
      expect(forgotRes.status).toBe(200);
      expect(await forgotRes.json()).toEqual({ ok: true });
      expect(sendMailMock).toHaveBeenCalledTimes(1);

      const resetMailText = sendMailMock.mock.calls[0]?.[0].text ?? "";
      const resetMatch = resetMailText.match(/reset-password\?token=([a-f0-9]{64})/);
      expect(resetMatch?.[1]).toBeTruthy();
      const resetToken = resetMatch![1];

      expect(await testPrisma.session.count({ where: { userId: user.id } })).toBe(2);
      expect(
        await testPrisma.authToken.count({ where: { userId: user.id, usedAt: null } }),
      ).toBe(2);

      const resetRes = await resetPasswordPost(
        jsonRequest("http://localhost:3000/api/auth/reset-password", {
          token: resetToken,
          password: "NewStrongPassword99!",
        }),
      );
      expect(resetRes.status).toBe(200);
      expect(await resetRes.json()).toEqual({ ok: true });

      const updatedUser = await testPrisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { passwordHash: true, emailVerifiedAt: true },
      });
      expect(updatedUser.passwordHash).not.toBe(defaultPasswordHash);
      expect(await verifyPassword("NewStrongPassword99!", updatedUser.passwordHash)).toBe(true);
      expect(await verifyPassword("Password123!", updatedUser.passwordHash)).toBe(false);
      expect(updatedUser.emailVerifiedAt).toBeInstanceOf(Date);

      // All pre-existing sessions must be revoked.
      expect(await testPrisma.session.count({ where: { userId: user.id } })).toBe(0);
      cookieJar.set(SESSION_COOKIE_NAME, existingSessionA.token);
      expect((await meGet()).status).toBe(401);

      // All pending AuthTokens (including pending EMAIL_VERIFY) must be marked used.
      expect(
        await testPrisma.authToken.count({ where: { userId: user.id, usedAt: null } }),
      ).toBe(0);
      const pendingVerifyRow = await testPrisma.authToken.findUniqueOrThrow({
        where: { id: pendingVerify.id },
        select: { usedAt: true },
      });
      expect(pendingVerifyRow.usedAt).toBeInstanceOf(Date);

      // Replaying the consumed reset token must fail with 400.
      const replayRes = await resetPasswordPost(
        jsonRequest("http://localhost:3000/api/auth/reset-password", {
          token: resetToken,
          password: "AnotherPassword88!",
        }),
      );
      expect(replayRes.status).toBe(400);
      const replayBody = (await replayRes.json()) as { code: string };
      expect(replayBody.code).toBe("RESET_TOKEN_INVALID");

      // Old password fails login while the new password succeeds.
      cookieJar.clear();
      const oldPwLogin = await loginPost(
        jsonRequest("http://localhost:3000/api/auth/login", {
          email: user.email,
          password: "Password123!",
        }),
      );
      expect(oldPwLogin.status).toBe(401);

      const newPwLogin = await loginPost(
        jsonRequest("http://localhost:3000/api/auth/login", {
          email: user.email,
          password: "NewStrongPassword99!",
        }),
      );
      expect(newPwLogin.status).toBe(200);
      expect(cookieJar.get(SESSION_COOKIE_NAME)).toBeTruthy();
    });
  });
});

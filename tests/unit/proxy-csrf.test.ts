import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));
import { config, proxy } from "@/proxy";
import { POST as uploadPost } from "@/app/api/files/upload/route";
import { POST as materialsPost } from "@/app/api/materials/route";

const ORIGINAL_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  APP_URL: process.env.APP_URL,
  DOMAIN: process.env.DOMAIN,
};

function setEnv(overrides: Partial<Record<"NODE_ENV" | "APP_URL" | "DOMAIN", string | undefined>>) {
  const env = process.env as Record<string, string | undefined>;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
}

function makeRequest(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    cookie?: string;
  } = {},
): NextRequest {
  const headers = new Headers(options.headers ?? {});
  if (options.cookie) {
    headers.set("cookie", options.cookie);
  }
  return new NextRequest(url, {
    method: options.method ?? "GET",
    headers,
  });
}

describe("src/proxy.ts — CSRF origin enforcement & route guard", () => {
  beforeEach(() => {
    setEnv({
      NODE_ENV: "development",
      APP_URL: "https://lms.school.edu",
      DOMAIN: undefined,
    });
  });

  afterEach(() => {
    setEnv(ORIGINAL_ENV);
  });

  it("allows safe HTTP methods (GET, HEAD, OPTIONS) on /api/** even with cross-origin headers", () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const res = proxy(
        makeRequest("https://lms.school.edu/api/vocab/decks", {
          method,
          headers: {
            origin: "https://evil.example",
            "sec-fetch-site": "cross-site",
          },
        }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("allows mutating /api/** requests when Origin matches APP_URL", () => {
    setEnv({ APP_URL: "https://lms.school.edu/" });
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const res = proxy(
        makeRequest("https://lms.school.edu/api/vocab/decks", {
          method,
          headers: {
            origin: "https://lms.school.edu",
            "sec-fetch-site": "same-origin",
          },
        }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("allows mutating /api/** requests when Origin is omitted and Referer matches expected origin", () => {
    const res = proxy(
      makeRequest("https://lms.school.edu/api/materials", {
        method: "POST",
        headers: {
          referer: "https://lms.school.edu/materials?filter=audio",
          "sec-fetch-site": "same-origin",
        },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("allows Sec-Fetch-Site: same-origin and none when Origin/Referer are absent (CLI or browser direct)", () => {
    for (const secFetchSite of ["same-origin", "none"]) {
      const res = proxy(
        makeRequest("https://lms.school.edu/api/profile", {
          method: "PATCH",
          headers: { "sec-fetch-site": secFetchSite },
        }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }

    const cliRes = proxy(
      makeRequest("https://lms.school.edu/api/profile", {
        method: "POST",
      }),
    );
    expect(cliRes.status).toBe(200);
    expect(cliRes.headers.get("x-middleware-next")).toBe("1");
  });

  it("rejects Sec-Fetch-Site cross-site and same-site on mutating /api/** requests with 403", async () => {
    for (const secFetchSite of ["cross-site", "same-site"]) {
      const res = proxy(
        makeRequest("https://lms.school.edu/api/vocab/decks", {
          method: "POST",
          headers: {
            origin: "https://lms.school.edu",
            "sec-fetch-site": secFetchSite,
          },
        }),
      );
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({
        code: "CSRF_ORIGIN_MISMATCH",
        error: "Cross-origin request blocked",
      });
    }
  });

  it("rejects Origin: null on mutating /api/** requests with 403", async () => {
    const res = proxy(
      makeRequest("https://lms.school.edu/api/classrooms", {
        method: "POST",
        headers: {
          origin: "null",
        },
      }),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      code: "CSRF_ORIGIN_MISMATCH",
      error: "Cross-origin request blocked",
    });
  });

  it("rejects cross-origin, scheme-mismatched, port-mismatched, or malformed Origin headers with 403", async () => {
    const badOrigins = [
      "https://evil.example",
      "https://evil.lms.school.edu",
      "http://lms.school.edu",
      "https://lms.school.edu:8443",
      "not-a-valid-origin",
    ];
    for (const badOrigin of badOrigins) {
      const res = proxy(
        makeRequest("https://lms.school.edu/api/exercises", {
          method: "DELETE",
          headers: { origin: badOrigin },
        }),
      );
      expect(res.status).toBe(403);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe("CSRF_ORIGIN_MISMATCH");
    }
  });

  it("rejects cross-origin or malformed Referer when Origin is absent with 403", async () => {
    for (const badReferer of ["https://evil.example/form", "://bad-referer"]) {
      const res = proxy(
        makeRequest("https://lms.school.edu/api/exercises", {
          method: "PUT",
          headers: { referer: badReferer },
        }),
      );
      expect(res.status).toBe(403);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe("CSRF_ORIGIN_MISMATCH");
    }
  });

  it("allows localhost origins in development even when APP_URL points elsewhere, while still blocking foreign origins", async () => {
    setEnv({
      NODE_ENV: "development",
      APP_URL: "https://lms.school.edu",
      DOMAIN: undefined,
    });

    for (const [hostname, localOrigin] of [
      ["localhost", "http://localhost:3000"],
      ["127.0.0.1", "http://127.0.0.1:3000"],
      ["[::1]", "http://[::1]:3000"],
    ] as const) {
      const req = makeRequest("http://localhost:3000/api/vocab/decks", {
        method: "POST",
        headers: { origin: localOrigin },
      });
      // NextRequest's constructor normalizes loopback literals to localhost; set nextUrl.hostname
      // explicitly to exercise all local hostnames handled by isLocalHostname().
      req.nextUrl.hostname = hostname;
      const okRes = proxy(req);
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get("x-middleware-next")).toBe("1");
    }

    // Mismatched port or foreign origin still rejected in dev
    const wrongPortRes = proxy(
      makeRequest("http://localhost:3000/api/vocab/decks", {
        method: "POST",
        headers: { origin: "http://localhost:4000" },
      }),
    );
    expect(wrongPortRes.status).toBe(403);

    const evilRes = proxy(
      makeRequest("http://localhost:3000/api/vocab/decks", {
        method: "POST",
        headers: { origin: "https://evil.example" },
      }),
    );
    expect(evilRes.status).toBe(403);
    expect((await evilRes.json()) as { code: string }).toMatchObject({
      code: "CSRF_ORIGIN_MISMATCH",
    });
  });

  it("enforces strict origin matching in production (rejecting localhost when APP_URL/DOMAIN is set and rejecting untrusted Host headers)", async () => {
    setEnv({
      NODE_ENV: "production",
      APP_URL: "https://lms.school.edu",
      DOMAIN: undefined,
    });

    const prodLocalRes = proxy(
      makeRequest("http://localhost:3000/api/vocab/decks", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
    );
    expect(prodLocalRes.status).toBe(403);

    const prodMatchRes = proxy(
      makeRequest("https://lms.school.edu/api/vocab/decks", {
        method: "POST",
        headers: { origin: "https://lms.school.edu" },
      }),
    );
    expect(prodMatchRes.status).toBe(200);

    // DOMAIN env fallback in production
    setEnv({
      NODE_ENV: "production",
      APP_URL: undefined,
      DOMAIN: "academy.example.org",
    });
    const domainMatch = proxy(
      makeRequest("https://academy.example.org/api/admin/settings", {
        method: "PATCH",
        headers: { origin: "https://academy.example.org" },
      }),
    );
    expect(domainMatch.status).toBe(200);

    const domainMismatch = proxy(
      makeRequest("https://academy.example.org/api/admin/settings", {
        method: "PATCH",
        headers: { origin: "https://attacker.example.org" },
      }),
    );
    expect(domainMismatch.status).toBe(403);

    // Strict mode in production with neither APP_URL nor DOMAIN refuses untrusted non-localhost Host
    setEnv({
      NODE_ENV: "production",
      APP_URL: undefined,
      DOMAIN: undefined,
    });
    const spoofedHostRes = proxy(
      makeRequest("https://evil.example/api/admin/users", {
        method: "DELETE",
        headers: {
          host: "evil.example",
          origin: "https://evil.example",
        },
      }),
    );
    expect(spoofedHostRes.status).toBe(403);
  });

  it("leaves non-/api/ routes unaffected by CSRF blocking and enforces optimistic session redirects on protected pages", () => {
    // Public route with cross-origin POST is unaffected by /api/ CSRF guard
    const publicRes = proxy(
      makeRequest("https://lms.school.edu/login", {
        method: "POST",
        headers: {
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
        },
      }),
    );
    expect(publicRes.status).toBe(200);
    expect(publicRes.headers.get("x-middleware-next")).toBe("1");

    // Protected route without session cookie redirects to /login with next param
    const unauthProtected = proxy(
      makeRequest("https://lms.school.edu/dashboard?tab=overview", {
        method: "GET",
      }),
    );
    expect(unauthProtected.status).toBe(307);
    expect(unauthProtected.headers.get("location")).toBe(
      "https://lms.school.edu/login?next=%2Fdashboard%3Ftab%3Doverview",
    );

    // Protected route with session cookie passes through without 403 even on POST
    const authedProtected = proxy(
      makeRequest("https://lms.school.edu/dashboard", {
        method: "POST",
        cookie: "vibelms_session=test-session-token",
        headers: {
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
        },
      }),
    );
    expect(authedProtected.status).toBe(200);
    expect(authedProtected.headers.get("x-middleware-next")).toBe("1");
  });

  it("sets Cache-Control: private, no-store on sensitive API routes and 403 CSRF errors, while preserving /api/files/* and /api/tts", () => {
    const noStorePaths = [
      "/api/auth/me",
      "/api/admin/users",
      "/api/ielts/attempts/1",
      "/api/submissions/1",
      "/api/grading/snippets",
      "/api/profile",
    ];
    for (const apiPath of noStorePaths) {
      const res = proxy(makeRequest(`https://lms.school.edu${apiPath}`, { method: "GET" }));
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control"), `Expected private, no-store on ${apiPath}`).toBe(
        "private, no-store",
      );
    }

    const csrfBlocked = proxy(
      makeRequest("https://lms.school.edu/api/profile", {
        method: "PATCH",
        headers: { origin: "https://evil.example" },
      }),
    );
    expect(csrfBlocked.status).toBe(403);
    expect(csrfBlocked.headers.get("cache-control")).toBe("private, no-store");

    for (const cacheablePath of ["/api/files/1", "/api/tts"]) {
      const res = proxy(makeRequest(`https://lms.school.edu${cacheablePath}`, { method: "GET" }));
      expect(res.status).toBe(200);
      const cc = res.headers.get("cache-control") ?? "";
      expect(cc, `Did not expect no-store on ${cacheablePath}`).not.toContain("no-store");
    }
  });

  it("excludes /api/files/upload, /api/files/drive-upload/*, and exact /api/materials from proxy matcher while matching /api/materials/[id] and other /api/* routes", () => {
    const apiMatcher = config.matcher[0];
    expect(apiMatcher).toBe(
      "/api/((?!files/upload(?:/|$)|files/drive-upload(?:/|$)|materials/?$).*)",
    );
    const matcherRegex = new RegExp(`^${apiMatcher}$`);

    expect(matcherRegex.test("/api/files/upload")).toBe(false);
    expect(matcherRegex.test("/api/files/upload/extra")).toBe(false);
    expect(matcherRegex.test("/api/files/drive-upload/init")).toBe(false);
    expect(matcherRegex.test("/api/files/drive-upload/session-123")).toBe(false);
    expect(matcherRegex.test("/api/materials")).toBe(false);
    expect(matcherRegex.test("/api/materials/")).toBe(false);

    expect(matcherRegex.test("/api/materials/mat_123")).toBe(true);
    expect(matcherRegex.test("/api/materials/mat_123/transcript")).toBe(true);
    expect(matcherRegex.test("/api/materials-other")).toBe(true);
    expect(matcherRegex.test("/api/files/123")).toBe(true);
    expect(matcherRegex.test("/api/vocab/decks")).toBe(true);
    expect(matcherRegex.test("/api/tts")).toBe(true);
  });

  it("enforces same-origin CSRF checks directly inside POST /api/files/upload", async () => {
    const crossOriginReq = new Request("https://lms.school.edu/api/files/upload", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "sec-fetch-site": "cross-site",
      },
    });
    const res = await uploadPost(crossOriginReq);
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      code: "CSRF_ORIGIN_MISMATCH",
      error: "Cross-origin request blocked",
    });

    const nullOriginReq = new Request("https://lms.school.edu/api/files/upload", {
      method: "POST",
      headers: { origin: "null" },
    });
    const nullRes = await uploadPost(nullOriginReq);
    expect(nullRes.status).toBe(403);
    expect(await nullRes.json()).toMatchObject({ code: "CSRF_ORIGIN_MISMATCH" });
  });

  it("enforces same-origin CSRF checks directly inside POST /api/materials", async () => {
    const crossOriginReq = new Request("https://lms.school.edu/api/materials", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "sec-fetch-site": "cross-site",
      },
    });
    const res = await materialsPost(crossOriginReq);
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      code: "CSRF_ORIGIN_MISMATCH",
      error: "Cross-origin request blocked",
    });

    const nullOriginReq = new Request("https://lms.school.edu/api/materials", {
      method: "POST",
      headers: { origin: "null" },
    });
    const nullRes = await materialsPost(nullOriginReq);
    expect(nullRes.status).toBe(403);
    expect(nullRes.headers.get("cache-control")).toBe("private, no-store");
    expect(await nullRes.json()).toMatchObject({ code: "CSRF_ORIGIN_MISMATCH" });

    const crossRefererReq = new Request("https://lms.school.edu/api/materials", {
      method: "POST",
      headers: { referer: "https://evil.example/upload" },
    });
    const refRes = await materialsPost(crossRefererReq);
    expect(refRes.status).toBe(403);
    expect(await refRes.json()).toMatchObject({ code: "CSRF_ORIGIN_MISMATCH" });
  });
});

import { NextResponse, type NextRequest } from "next/server";
import { resolveAppOrigin } from "@/lib/security/origin";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/schedule",
  "/classrooms",
  "/exercises",
  "/submissions",
  "/grading",
  "/ielts",
  "/vocab",
  "/materials",
  "/profile",
  "/progress",
  "/admin",
];

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "localhost" || lower === "127.0.0.1" || lower === "::1" || lower === "[::1]";
}

function isSameOriginApiMutation(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }

  const expectedOrigin = resolveAppOrigin(request, { strict: true });
  const allowedOrigins = new Set<string>([expectedOrigin]);

  if (process.env.NODE_ENV !== "production") {
    const reqOrigin = request.nextUrl.origin.replace(/\/+$/, "");
    try {
      const parsed = new URL(reqOrigin);
      if (isLocalHostname(parsed.hostname)) {
        allowedOrigins.add(reqOrigin);
      }
    } catch {
      // Ignore malformed nextUrl
    }
  }

  const rawOrigin = request.headers.get("origin")?.trim();
  if (rawOrigin) {
    if (rawOrigin === "null") return false;
    try {
      const normalized = new URL(rawOrigin).origin.replace(/\/+$/, "");
      return allowedOrigins.has(normalized);
    } catch {
      return false;
    }
  }

  const rawReferer = request.headers.get("referer")?.trim();
  if (rawReferer) {
    try {
      const normalized = new URL(rawReferer).origin.replace(/\/+$/, "");
      return allowedOrigins.has(normalized);
    } catch {
      return false;
    }
  }

  // Non-browser clients (CLI, server health checks, automated tests) omit Origin/Referer/Sec-Fetch-Site.
  return true;
}

/**
 * Enforces same-origin CSRF checks on state-changing `/api/**` routes and performs
 * lightweight optimistic redirects for protected pages. Real session verification and
 * RBAC are strictly enforced inside Server Components and Route Handlers.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (MUTATING_METHODS.has(request.method.toUpperCase()) && !isSameOriginApiMutation(request)) {
      return NextResponse.json(
        { code: "CSRF_ORIGIN_MISMATCH", error: "Cross-origin request blocked" },
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const response = NextResponse.next();
    if (!pathname.startsWith("/api/files/") && pathname !== "/api/tts") {
      response.headers.set("Cache-Control", "private, no-store");
    }
    return response;
  }

  const hasSessionCookie = Boolean(request.cookies.get("vibelms_session")?.value);

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/:path*",
    "/dashboard/:path*",
    "/schedule",
    "/schedule/:path*",
    "/classrooms/:path*",
    "/exercises/:path*",
    "/submissions/:path*",
    "/grading/:path*",
    "/ielts/:path*",
    "/vocab",
    "/vocab/:path*",
    "/materials",
    "/materials/:path*",
    "/profile",
    "/profile/:path*",
    "/progress/:path*",
    "/admin/:path*",
  ],
};

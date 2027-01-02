import { NextResponse, type NextRequest } from "next/server";
import {
  csrfOriginMismatchResponse,
  isSameOriginApiMutation,
} from "@/lib/security/origin";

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

/**
 * Enforces same-origin CSRF checks on state-changing `/api/**` routes and performs
 * lightweight optimistic redirects for protected pages. Real session verification and
 * RBAC are strictly enforced inside Server Components and Route Handlers.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (MUTATING_METHODS.has(request.method.toUpperCase()) && !isSameOriginApiMutation(request)) {
      return csrfOriginMismatchResponse();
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
    "/api/((?!files/upload(?:/|$)|files/drive-upload(?:/|$)|materials/?$).*)",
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

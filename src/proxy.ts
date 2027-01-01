import { NextResponse, type NextRequest } from "next/server";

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

/**
 * Lightweight optimistic redirect only. Real session verification and RBAC
 * are strictly enforced inside Server Components and Route Handlers.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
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

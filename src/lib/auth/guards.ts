import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  getCurrentUser,
  requiresStrictEmailVerification,
  type SessionUser,
} from "./session";

export class AuthError extends Error {
  constructor(
    public readonly status: 401 | 403 | 404 | 409 | 400,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

export async function requireUserPage(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (await requiresStrictEmailVerification(user)) {
    redirect(`/verify-email?email=${encodeURIComponent(user.email)}`);
  }
  return user;
}

export async function requireRolePage(
  roles: ReadonlyArray<SessionUser["role"]>,
): Promise<SessionUser> {
  const user = await requireUserPage();
  if (!roles.includes(user.role)) redirect("/dashboard");
  return user;
}

export async function requireUserApi(options?: {
  allowUnverified?: boolean;
}): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError(401, "Authentication required");
  if (!options?.allowUnverified && (await requiresStrictEmailVerification(user))) {
    throw new AuthError(
      403,
      "Please verify your email address before continuing.",
      "EMAIL_NOT_VERIFIED",
    );
  }
  return user;
}

export async function requireRoleApi(
  roles: ReadonlyArray<SessionUser["role"]>,
): Promise<SessionUser> {
  const user = await requireUserApi();
  if (!roles.includes(user.role)) throw new AuthError(403, "Forbidden: insufficient role");
  return user;
}

export async function requireClassroomAccess(
  user: SessionUser,
  classroomId: string,
  mode: "read" | "manage" = "read",
) {
  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: { id: true, teacherId: true, isArchived: true, title: true },
  });
  if (!classroom) throw new AuthError(404, "Classroom not found");

  if (user.role === "ADMIN") return classroom;
  if (classroom.teacherId === user.id) return classroom;

  if (mode === "read" && user.role === "STUDENT") {
    const member = await prisma.classroomMember.findUnique({
      where: { classroomId_studentId: { classroomId, studentId: user.id } },
      select: { id: true },
    });
    if (member) return classroom;
  }

  throw new AuthError(403, "You do not have access to this classroom");
}

export async function readJsonBody<T = unknown>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new AuthError(400, "Invalid JSON request body");
  }
}

export async function readOptionalJsonBody<T = Record<string, unknown>>(
  request: Request,
): Promise<T> {
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    throw new AuthError(400, "Invalid JSON request body");
  }
  if (raw.trim() === "") {
    return {} as T;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AuthError(400, "Invalid JSON request body");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AuthError(400, "Invalid JSON request body");
  }
  return parsed as T;
}

export async function readFormData(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw new AuthError(400, "Invalid multipart form data");
  }
}

const API_ERROR_HEADERS = { "Cache-Control": "private, no-store" } as const;

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof AuthError) {
    return NextResponse.json(
      error.code ? { code: error.code, error: error.message } : { error: error.message },
      { status: error.status, headers: API_ERROR_HEADERS },
    );
  }
  if (error instanceof SyntaxError) {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400, headers: API_ERROR_HEADERS },
    );
  }
  console.error("[API Error]", error);
  return NextResponse.json(
    { error: "Internal server error" },
    { status: 500, headers: API_ERROR_HEADERS },
  );
}

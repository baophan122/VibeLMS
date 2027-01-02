import { NextResponse } from "next/server";
import { prisma, ensureSqlitePragmas } from "@/lib/db";
import { RegisterSchema } from "@/lib/schemas";
import { AuthError, readJsonBody } from "@/lib/auth/guards";
import { hashPassword } from "@/lib/auth/password";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { canRunInitialSetup } from "@/lib/auth/setup";
import { issueAuthToken } from "@/lib/auth/tokens";
import { getAppBaseUrl, isSmtpConfigured, sendMail } from "@/lib/email/mailer";
import { buildVerifyEmailMessage } from "@/lib/email/templates";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { pickAvatarColor } from "@/lib/utils";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`register:${ip}`, 10, 60 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { code: "RATE_LIMITED", error: "Too many registration attempts from this IP. Try again later." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    await ensureSqlitePragmas();
    const userCount = await prisma.user.count();
    if (canRunInitialSetup(userCount)) {
      return NextResponse.json(
        { code: "SETUP_REQUIRED", error: "Please complete initial administrator setup first." },
        { status: 409 },
      );
    }
    const settings = await getSiteSettings();
    if (!settings.allowSelfRegistration) {
      return NextResponse.json(
        { code: "SELF_REGISTRATION_DISABLED", error: "Self-registration is currently disabled by your administrator." },
        { status: 403 },
      );
    }
    const body = await readJsonBody(request);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ code: "INVALID_BODY", error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { code: "INVALID_REGISTER_DETAILS", error: parsed.error.issues[0]?.message ?? "Invalid registration details" },
        { status: 400 },
      );
    }

    // Resolve required inviteCode BEFORE checking email existence to prevent
    // pre-auth email enumeration without a valid teacher or classroom code.
    const code = parsed.data.inviteCode;
    const matchedTeacher = await prisma.user.findFirst({
      where: {
        teacherCode: code,
        isActive: true,
        role: "TEACHER",
      },
      select: { id: true, name: true },
    });

    const matchedClassroom = !matchedTeacher
      ? await prisma.classroom.findUnique({
          where: { joinCode: code },
          select: {
            id: true,
            title: true,
            teacherId: true,
            joinEnabled: true,
            isArchived: true,
            isIeltsClass: true,
          },
        })
      : null;

    if (!matchedTeacher && (!matchedClassroom || matchedClassroom.isArchived)) {
      return NextResponse.json(
        { code: "INVALID_INVITE_CODE", error: "Invalid teacher code or class code. Please check the code from your teacher." },
        { status: 404 },
      );
    }

    if (matchedClassroom && !matchedClassroom.joinEnabled) {
      return NextResponse.json(
        { code: "CLASSROOM_JOIN_DISABLED", error: "Joining this classroom by code is currently disabled." },
        { status: 403 },
      );
    }

    const existing = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json({ code: "EMAIL_ALREADY_EXISTS", error: "An account with this email already exists" }, { status: 409 });
    }

    const passwordHash = await hashPassword(parsed.data.password);

    // Public self-registration is strictly locked to STUDENT role.
    const { user, resolvedClassroom } = await prisma.$transaction(async (tx) => {
      let freshTeacher: { id: string; name: string } | null = null;
      if (matchedTeacher) {
        freshTeacher = await tx.user.findFirst({
          where: {
            id: matchedTeacher.id,
            teacherCode: code,
            isActive: true,
            role: "TEACHER",
          },
          select: { id: true, name: true },
        });
        if (!freshTeacher) {
          throw new AuthError(
            404,
            "Invalid teacher code or class code. Please check the code from your teacher.",
            "INVALID_INVITE_CODE",
          );
        }
      }

      let freshClassroom: {
        id: string;
        title: string;
        teacherId: string;
        joinCode: string;
        joinEnabled: boolean;
        isArchived: boolean;
        isIeltsClass: boolean;
      } | null = null;
      if (matchedClassroom) {
        freshClassroom = await tx.classroom.findUnique({
          where: { id: matchedClassroom.id },
          select: {
            id: true,
            title: true,
            teacherId: true,
            joinCode: true,
            joinEnabled: true,
            isArchived: true,
            isIeltsClass: true,
          },
        });
        if (!freshClassroom || freshClassroom.isArchived || freshClassroom.joinCode !== code) {
          throw new AuthError(
            404,
            "Invalid teacher code or class code. Please check the code from your teacher.",
            "INVALID_INVITE_CODE",
          );
        }
        if (!freshClassroom.joinEnabled) {
          throw new AuthError(
            403,
            "Joining this classroom by code is currently disabled.",
            "CLASSROOM_JOIN_DISABLED",
          );
        }
      }

      const assignedTeacherId = freshTeacher
        ? freshTeacher.id
        : freshClassroom!.teacherId;

      const created = await tx.user.create({
        data: {
          name: parsed.data.name,
          email: parsed.data.email,
          passwordHash,
          role: "STUDENT",
          assignedTeacherId,
          lastSeenAt: new Date(),
          avatarColor: pickAvatarColor(parsed.data.email),
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          avatarColor: true,
          assignedTeacherId: true,
        },
      });

      if (freshClassroom) {
        await tx.classroomMember.create({
          data: {
            classroomId: freshClassroom.id,
            studentId: created.id,
          },
        });
        await tx.notification.create({
          data: {
            userId: freshClassroom.teacherId,
            type: "STUDENT_JOINED",
            title: `${created.name} joined ${freshClassroom.title}`,
            body: `Registered using class code ${code}.`,
            href: `/classrooms/${freshClassroom.id}/students`,
          },
        });
      } else if (freshTeacher) {
        await tx.notification.create({
          data: {
            userId: freshTeacher.id,
            type: "STUDENT_ASSIGNED",
            title: `${created.name} joined as your student`,
            body: `Registered using your teacher code ${code}.`,
            href: `/profile/${created.id}`,
          },
        });
      }

      return { user: created, resolvedClassroom: freshClassroom };
    });

    const smtpReady = isSmtpConfigured();
    const shouldVerify = smtpReady && settings.emailVerificationMode !== "off";
    const isStrictVerify = smtpReady && settings.emailVerificationMode === "strict";

    let verificationEmailSent = false;
    if (shouldVerify) {
      try {
        const [{ token, code }, { locale }] = await Promise.all([
          issueAuthToken(user.id, "EMAIL_VERIFY"),
          getServerMessages(),
        ]);
        const verifyUrl = `${getAppBaseUrl(request)}/verify-email?token=${encodeURIComponent(token)}`;
        const msg = buildVerifyEmailMessage({
          brandName: settings.brandName,
          primaryColor: settings.primaryColor,
          locale,
          recipientName: user.name,
          verifyUrl,
          code: code ?? "000000",
          customTemplatesJson: settings.emailTemplatesJson,
        });
        const mailRes = await sendMail({ to: user.email, ...msg });
        verificationEmailSent = mailRes.delivered;
      } catch (mailErr) {
        console.error("[Register Verification Email Error]", mailErr);
      }
    }

    if (isStrictVerify) {
      return NextResponse.json(
        {
          user,
          requiresEmailVerification: true,
          verificationEmailSent,
          studentCategory: resolvedClassroom?.isIeltsClass ? "IELTS" : "GENERAL",
          classroomId: resolvedClassroom?.id ?? null,
        },
        { status: 201 },
      );
    }

    const { token, expiresAt } = await createSession(user.id);
    await setSessionCookie(token, expiresAt);

    return NextResponse.json(
      {
        user,
        requiresEmailVerification: false,
        verificationEmailSent,
        studentCategory: resolvedClassroom?.isIeltsClass ? "IELTS" : "GENERAL",
        classroomId: resolvedClassroom?.id ?? null,
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { code: err.code ?? "INVALID_BODY", error: err.message },
        { status: err.status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
    ) {
      return NextResponse.json(
        {
          code: "EMAIL_ALREADY_EXISTS",
          error: "An account with this email already exists",
        },
        { status: 409, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error("[Register Error]", err);
    return NextResponse.json(
      { code: "REGISTER_SERVER_ERROR", error: "Unable to create account" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

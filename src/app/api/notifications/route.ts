import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  AuthError,
  requireUserApi,
  readOptionalJsonBody,
  handleApiError,
} from "@/lib/auth/guards";

const MarkNotificationReadSchema = z
  .object({
    id: z.string().trim().min(1).optional(),
  })
  .strict();

export async function GET() {
  try {
    const user = await requireUserApi();
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          href: true,
          readAt: true,
          createdAt: true,
        },
      }),
      prisma.notification.count({
        where: { userId: user.id, readAt: null },
      }),
    ]);
    return NextResponse.json({ notifications, unreadCount });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireUserApi();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = MarkNotificationReadSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AuthError(400, "Invalid notification payload");
    }
    const notificationId = parsed.data.id ?? null;
    await prisma.notification.updateMany({
      where: {
        userId: user.id,
        readAt: null,
        ...(notificationId ? { id: notificationId } : {}),
      },
      data: { readAt: new Date() },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

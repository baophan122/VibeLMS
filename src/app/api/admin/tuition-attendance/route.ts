import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { formatDateKeyInTimeZone } from "@/lib/time/timezone";
import {
  computeSessionDurationHours,
  isValidAttendanceStatus,
  summarizeAttendanceForTuition,
  type AttendanceTuitionRecord,
} from "@/lib/classrooms/attendance";

export async function GET(request: Request) {
  try {
    await requireRoleApi(["ADMIN"]);
    const url = new URL(request.url);
    const studentId = url.searchParams.get("studentId")?.trim();
    const year = Number(url.searchParams.get("year"));
    const month = Number(url.searchParams.get("month")); // 1..12

    if (!studentId || !Number.isInteger(year) || year < 2020 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
      return NextResponse.json(
        { error: "Provide valid studentId, year, and month (1-12)." },
        { status: 400 },
      );
    }

    const settings = await getSiteSettings();

    // Pad by +/- 1 day in UTC so any configured IANA timezone boundary is fully captured,
    // then filter precisely by the local YYYY-MM prefix.
    const rangeStart = new Date(Date.UTC(year, month - 1, 1) - 24 * 3600 * 1000);
    const rangeEnd = new Date(Date.UTC(year, month, 1) + 24 * 3600 * 1000);
    const targetPrefix = `${year}-${String(month).padStart(2, "0")}-`;

    const rows = await prisma.sessionAttendance.findMany({
      where: {
        studentId,
        session: {
          startsAt: { gte: rangeStart, lt: rangeEnd },
        },
      },
      include: {
        session: {
          select: {
            id: true,
            title: true,
            startsAt: true,
            endsAt: true,
          },
        },
      },
      orderBy: { session: { startsAt: "asc" } },
      take: 500,
    });

    const records: AttendanceTuitionRecord[] = [];
    for (const row of rows) {
      const dateKey = formatDateKeyInTimeZone(row.session.startsAt, settings.timezone);
      if (!dateKey.startsWith(targetPrefix)) continue;
      if (!isValidAttendanceStatus(row.status)) continue;
      records.push({
        dateKey,
        status: row.status,
        durationHours: computeSessionDurationHours(
          row.session.startsAt,
          row.session.endsAt,
          row.durationMinutes,
        ),
        title: row.session.title,
      });
    }

    const summary = summarizeAttendanceForTuition(records);
    return NextResponse.json({
      studentId,
      year,
      month,
      ...summary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

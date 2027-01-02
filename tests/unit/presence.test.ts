import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  ONLINE_WINDOW_MS,
  formatLastSeen,
  isUserOnline,
  offlineTimestamp,
} from "@/lib/auth/presence";
import * as guards from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { GET as getPresenceStudents } from "@/app/api/presence/students/route";

describe("user online presence", () => {
  const now = Date.UTC(2026, 11, 29, 12, 0, 0);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("marks users online within the active window and offline once expired", () => {
    expect(isUserOnline(null, now)).toBe(false);
    expect(isUserOnline(undefined, now)).toBe(false);
    expect(isUserOnline(new Date(now - 30_000), now)).toBe(true);
    expect(isUserOnline(new Date(now - ONLINE_WINDOW_MS), now)).toBe(true);
    expect(isUserOnline(new Date(now - ONLINE_WINDOW_MS - 1_000), now)).toBe(false);
    expect(isUserOnline(offlineTimestamp(now), now)).toBe(false);
  });

  it("formats relative last-seen labels in English and Vietnamese", () => {
    expect(formatLastSeen(null, "en", now)).toBe("Not seen yet");
    expect(formatLastSeen(null, "vi", now)).toBe("Chưa hoạt động");
    expect(formatLastSeen(new Date(now - 10_000), "en", now)).toBe("Online");
    expect(formatLastSeen(new Date(now - 10_000), "vi", now)).toBe("Đang trực tuyến");
    expect(formatLastSeen(new Date(now - 5 * 60_000), "en", now)).toBe("5m ago");
    expect(formatLastSeen(new Date(now - 5 * 60_000), "vi", now)).toBe("5 phút trước");
    expect(formatLastSeen(new Date(now - 3 * 3600_000), "en", now)).toBe("3h ago");
    expect(formatLastSeen(new Date(now - 3 * 3600_000), "vi", now)).toBe("3 giờ trước");
    expect(formatLastSeen(new Date(now - 4 * 86400_000), "en", now)).toBe("4d ago");
    expect(formatLastSeen(new Date(now - 4 * 86400_000), "vi", now)).toBe("4 ngày trước");
  });

  it("applies SQL lastSeenAt cutoff and take=100 for ?onlineOnly=1", async () => {
    vi.spyOn(guards, "requireRoleApi").mockResolvedValue({
      id: "admin-1",
      role: "ADMIN",
      name: "Admin",
      email: "admin@test.local",
      avatarColor: "#1D4E89",
      avatarFileId: null,
      emailVerifiedAt: new Date(),
    } as never);

    const recent = new Date(Date.now() - 15_000);
    const findManySpy = vi.spyOn(prisma.user, "findMany").mockResolvedValue([
      {
        id: "stu-1",
        name: "Online Learner",
        avatarColor: "#0E7490",
        avatarFileId: null,
        lastSeenAt: recent,
      },
    ] as never);

    const res = await getPresenceStudents(
      new Request("http://localhost:3000/api/presence/students?onlineOnly=1"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.onlineCount).toBe(1);
    expect(body.students).toHaveLength(1);
    expect(body.students[0].isOnline).toBe(true);

    const callArgs = findManySpy.mock.calls[0]?.[0] as {
      where?: { role?: string; isActive?: boolean; lastSeenAt?: { gte?: Date } };
      take?: number;
    };
    expect(callArgs.take).toBe(100);
    expect(callArgs.where?.role).toBe("STUDENT");
    expect(callArgs.where?.isActive).toBe(true);
    expect(callArgs.where?.lastSeenAt?.gte).toBeInstanceOf(Date);
    expect(Date.now() - callArgs.where!.lastSeenAt!.gte!.getTime()).toBeLessThanOrEqual(
      ONLINE_WINDOW_MS + 5_000,
    );
  });

  it("scopes ?scope=oneOnOne to non-classroom students for teachers and admins", async () => {
    vi.spyOn(guards, "requireRoleApi").mockResolvedValue({
      id: "teacher-1",
      role: "TEACHER",
      name: "Teacher",
      email: "teacher@test.local",
      avatarColor: "#1D4E89",
      avatarFileId: null,
      emailVerifiedAt: new Date(),
    } as never);

    const findManySpy = vi.spyOn(prisma.user, "findMany").mockResolvedValue([] as never);

    const res = await getPresenceStudents(
      new Request("http://localhost:3000/api/presence/students?scope=oneOnOne"),
    );
    expect(res.status).toBe(200);

    const callArgs = findManySpy.mock.calls[0]?.[0] as {
      where?: {
        assignedTeacherId?: string;
        memberships?: { none?: { classroom?: { isArchived?: boolean } } };
        OR?: unknown;
      };
      take?: number;
    };
    expect(callArgs.take).toBe(300);
    expect(callArgs.where?.assignedTeacherId).toBe("teacher-1");
    expect(callArgs.where?.memberships).toEqual({ none: { classroom: { isArchived: false } } });
    expect(callArgs.where?.OR).toBeUndefined();
  });

  it("ignores whitespace-only ?classroomId instead of hitting 404 classroom lookup", async () => {
    vi.spyOn(guards, "requireRoleApi").mockResolvedValue({
      id: "teacher-1",
      role: "TEACHER",
      name: "Teacher",
      email: "teacher@test.local",
      avatarColor: "#1D4E89",
      avatarFileId: null,
      emailVerifiedAt: new Date(),
    } as never);

    const classroomSpy = vi.spyOn(prisma.classroom, "findUnique");
    const findManySpy = vi.spyOn(prisma.user, "findMany").mockResolvedValue([] as never);

    const res = await getPresenceStudents(
      new Request("http://localhost:3000/api/presence/students?classroomId=%20%20"),
    );
    expect(res.status).toBe(200);
    expect(classroomSpy).not.toHaveBeenCalled();
    expect(findManySpy).toHaveBeenCalledTimes(1);
  });

  it("supports ?classroomId with ?onlineOnly=1 cutoff and take=100", async () => {
    vi.spyOn(guards, "requireRoleApi").mockResolvedValue({
      id: "teacher-1",
      role: "TEACHER",
      name: "Teacher",
      email: "teacher@test.local",
      avatarColor: "#1D4E89",
      avatarFileId: null,
      emailVerifiedAt: new Date(),
    } as never);

    vi.spyOn(prisma.classroom, "findUnique").mockResolvedValue({
      id: "cls-1",
      teacherId: "teacher-1",
    } as never);

    const memberSpy = vi.spyOn(prisma.classroomMember, "findMany").mockResolvedValue([] as never);

    const res = await getPresenceStudents(
      new Request("http://localhost:3000/api/presence/students?classroomId=cls-1&onlineOnly=1"),
    );
    expect(res.status).toBe(200);

    const callArgs = memberSpy.mock.calls[0]?.[0] as {
      where?: { classroomId?: string; student?: { isActive?: boolean; lastSeenAt?: { gte?: Date } } };
      take?: number;
    };
    expect(callArgs.take).toBe(100);
    expect(callArgs.where?.classroomId).toBe("cls-1");
    expect(callArgs.where?.student?.lastSeenAt?.gte).toBeInstanceOf(Date);
  });
});

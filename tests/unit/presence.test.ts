import { describe, expect, it } from "vitest";
import {
  ONLINE_WINDOW_MS,
  formatLastSeen,
  isUserOnline,
  offlineTimestamp,
} from "@/lib/auth/presence";

describe("user online presence", () => {
  const now = Date.UTC(2026, 11, 29, 12, 0, 0);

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
});

export interface HeatmapDay {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  totalReviews: number;
  heatmap: HeatmapDay[];
}

export function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function levelForCount(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count <= 3) return 1;
  if (count <= 8) return 2;
  if (count <= 15) return 3;
  return 4;
}

export function computeStudyStreaks(
  reviewDates: Date[],
  today: Date = new Date(),
  days = 84,
): StreakStats {
  const counts = new Map<string, number>();
  for (const d of reviewDates) {
    const key = toUtcDateKey(d);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  // Build 12-week (84-day) calendar ending today
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const heatmap: HeatmapDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86_400_000);
    const key = toUtcDateKey(d);
    const count = counts.get(key) ?? 0;
    heatmap.push({ dateKey: key, count, level: levelForCount(count) });
  }

  // Current streak: count backwards from today (or yesterday if today has 0 reviews yet)
  let currentStreak = 0;
  const todayKey = toUtcDateKey(end);
  const startOffset = counts.get(todayKey) ? 0 : 1;
  for (let i = startOffset; i < 3650; i++) {
    const key = toUtcDateKey(new Date(end.getTime() - i * 86_400_000));
    if (counts.get(key)) currentStreak++;
    else break;
  }

  // Longest streak across all distinct active review days
  const sortedKeys = [...counts.keys()].sort();
  let longestStreak = 0;
  let running = 0;
  let prevMs: number | null = null;
  for (const key of sortedKeys) {
    const ms = Date.parse(`${key}T00:00:00Z`);
    if (prevMs != null && Math.round((ms - prevMs) / 86_400_000) === 1) {
      running++;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevMs = ms;
  }

  return {
    currentStreak,
    longestStreak,
    totalReviews: reviewDates.length,
    heatmap,
  };
}

export type SanitizeUrlResult =
  | { ok: true; url: string | null }
  | { ok: false; error: string };

/**
 * Validates and normalizes an optional classroom meeting link (Zoom, Google Meet, Teams, etc.).
 * Strictly permits only http:// and https:// URLs to prevent javascript:/data: XSS links.
 */
export function sanitizeMeetingUrl(raw: string | null | undefined): SanitizeUrlResult {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { ok: true, url: null };
  if (trimmed.length > 500) {
    return { ok: false, error: "Meeting link is too long." };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, error: "Meeting link cannot contain spaces." };
  }

  // Explicitly reject dangerous or non-web schemes before any normalization.
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== "http" && scheme !== "https") {
      return { ok: false, error: "Meeting link must start with https:// or http://." };
    }
  }

  const candidate = schemeMatch ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: "Meeting link must start with https:// or http://." };
    }
    if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
      return { ok: false, error: "Enter a valid meeting link (e.g. https://meet.google.com/...)." };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: "Enter a valid meeting link (e.g. https://meet.google.com/...)." };
  }
}

export interface SessionOccurrence {
  startsAt: Date;
  endsAt: Date;
}

export function buildSessionOccurrences(params: {
  startsAt: Date;
  endsAt: Date;
  repeatWeeks?: number;
}): { ok: true; occurrences: SessionOccurrence[] } | { ok: false; error: string } {
  if (Number.isNaN(params.startsAt.getTime()) || Number.isNaN(params.endsAt.getTime())) {
    return { ok: false, error: "Invalid session start or end time." };
  }
  if (params.endsAt.getTime() <= params.startsAt.getTime()) {
    return { ok: false, error: "End time must be after start time." };
  }
  const durationMs = params.endsAt.getTime() - params.startsAt.getTime();
  if (durationMs > 24 * 3_600_000) {
    return { ok: false, error: "A single session cannot exceed 24 hours." };
  }

  const weeks = Math.max(1, Math.min(16, Math.floor(params.repeatWeeks ?? 1)));
  const occurrences: SessionOccurrence[] = [];
  for (let i = 0; i < weeks; i++) {
    const occStart = new Date(params.startsAt.getTime());
    occStart.setDate(occStart.getDate() + i * 7);
    occurrences.push({
      startsAt: occStart,
      endsAt: new Date(occStart.getTime() + durationMs),
    });
  }
  return { ok: true, occurrences };
}

export interface CalendarDayCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Builds a Monday-first month grid (35 or 42 cells) for the given year & 0-indexed month.
 */
export function getMonthCalendarCells(year: number, monthIndex: number): CalendarDayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(Date.UTC(year, monthIndex, 1 - startOffset + i));
    const y = cellDate.getUTCFullYear();
    const m = String(cellDate.getUTCMonth() + 1).padStart(2, "0");
    const day = String(cellDate.getUTCDate()).padStart(2, "0");
    cells.push({
      dateKey: `${y}-${m}-${day}`,
      dayNumber: cellDate.getUTCDate(),
      inCurrentMonth: cellDate.getUTCMonth() === monthIndex,
    });
  }
  return cells;
}

export type HighlightColor = "yellow" | "green" | "pink" | "blue" | "orange" | "purple";

export const HIGHLIGHT_COLOR_PALETTE: ReadonlyArray<{
  key: HighlightColor;
  hex: string;
  label: string;
  labelVi: string;
}> = [
  { key: "yellow", hex: "#FACC15", label: "Yellow", labelVi: "Vàng" },
  { key: "green", hex: "#4ADE80", label: "Green", labelVi: "Xanh lá" },
  { key: "pink", hex: "#F472B6", label: "Pink", labelVi: "Hồng" },
  { key: "blue", hex: "#60A5FA", label: "Blue", labelVi: "Xanh dương" },
  { key: "orange", hex: "#FB923C", label: "Orange", labelVi: "Cam" },
  { key: "purple", hex: "#C084FC", label: "Purple", labelVi: "Tím" },
];

const VALID_COLORS = new Set<string>(HIGHLIGHT_COLOR_PALETTE.map((c) => c.key));

export function getHighlightHex(color: HighlightColor): string {
  return HIGHLIGHT_COLOR_PALETTE.find((c) => c.key === color)?.hex ?? "#FACC15";
}

export function getHighlightColorLabel(
  color: HighlightColor,
  locale: "en" | "vi" = "en",
): string {
  const meta = HIGHLIGHT_COLOR_PALETTE.find((c) => c.key === color);
  if (!meta) return color;
  return locale === "vi" ? meta.labelVi : meta.label;
}

export interface PassageMark {
  id: string;
  groupId: string;
  quote: string;
  startOffset?: number;
  endOffset?: number;
  highlighted: boolean;
  color: HighlightColor;
  note?: string;
  bookmarked: boolean;
  createdAt?: string;
}

export interface PassageSegment {
  start: number;
  end: number;
  text: string;
  marks: PassageMark[];
}

export function normalizePassageMarks(raw: unknown): PassageMark[] {
  if (!Array.isArray(raw)) return [];
  const result: PassageMark[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<PassageMark> & { groupId?: string; quote?: string };
    if (typeof obj.groupId !== "string" || typeof obj.quote !== "string" || !obj.quote.trim()) {
      continue;
    }
    const color: HighlightColor = VALID_COLORS.has(String(obj.color))
      ? (obj.color as HighlightColor)
      : "yellow";
    const rawId = typeof obj.id === "string" ? obj.id.trim() : "";
    const safeId = rawId
      ? rawId.replace(/[^A-Za-z0-9_-]+/g, "_")
      : `pm-${i}-${
          obj.quote
            .slice(0, 12)
            .replace(/[^A-Za-z0-9_-]+/g, "-")
            .replace(/^-+|-+$/g, "") || "mark"
        }`;
    result.push({
      id: safeId,
      groupId: obj.groupId,
      quote: obj.quote,
      startOffset:
        typeof obj.startOffset === "number" &&
        Number.isInteger(obj.startOffset) &&
        obj.startOffset >= 0
          ? obj.startOffset
          : undefined,
      endOffset:
        typeof obj.endOffset === "number" &&
        Number.isInteger(obj.endOffset) &&
        obj.endOffset >= 0
          ? obj.endOffset
          : undefined,
      highlighted: typeof obj.highlighted === "boolean" ? obj.highlighted : true,
      color,
      note: typeof obj.note === "string" && obj.note.trim() ? obj.note : undefined,
      bookmarked: Boolean(obj.bookmarked),
      createdAt: typeof obj.createdAt === "string" ? obj.createdAt : undefined,
    });
  }
  return result;
}

/**
 * Splits a passage into non-overlapping segments covering highlights, notes,
 * and bookmarked phrases — safely supporting overlapping spans and legacy
 * quote-only entries without exact offsets.
 */
export function slicePassageMarks(text: string, groupMarks: PassageMark[]): PassageSegment[] {
  if (!text) return [];
  if (groupMarks.length === 0) {
    return [{ start: 0, end: text.length, text, marks: [] }];
  }

  const resolved: Array<{ mark: PassageMark; start: number; end: number }> = [];
  for (const mark of groupMarks) {
    if (
      mark.startOffset != null &&
      mark.endOffset != null &&
      mark.startOffset >= 0 &&
      mark.endOffset <= text.length &&
      mark.startOffset < mark.endOffset &&
      text.slice(mark.startOffset, mark.endOffset) === mark.quote
    ) {
      resolved.push({ mark, start: mark.startOffset, end: mark.endOffset });
    } else if (
      mark.startOffset != null &&
      mark.startOffset >= 0 &&
      mark.startOffset + mark.quote.length <= text.length &&
      text.slice(mark.startOffset, mark.startOffset + mark.quote.length) === mark.quote
    ) {
      resolved.push({
        mark,
        start: mark.startOffset,
        end: mark.startOffset + mark.quote.length,
      });
    } else {
      const idx = text.indexOf(mark.quote);
      if (idx !== -1) {
        resolved.push({ mark, start: idx, end: idx + mark.quote.length });
      }
    }
  }

  if (resolved.length === 0) {
    return [{ start: 0, end: text.length, text, marks: [] }];
  }

  const boundaries = new Set<number>([0, text.length]);
  for (const r of resolved) {
    boundaries.add(r.start);
    boundaries.add(r.end);
  }
  const sorted = [...boundaries].sort((a, b) => a - b);
  const segments: PassageSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;
    const marks = resolved
      .filter((r) => r.start <= start && r.end >= end)
      .map((r) => r.mark);
    segments.push({ start, end, text: text.slice(start, end), marks });
  }

  return segments;
}

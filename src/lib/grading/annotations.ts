export interface AnnotationSpan {
  id: string;
  targetKey: string;
  startOffset: number | null;
  endOffset: number | null;
  quoteText: string | null;
  audioTimeSec: number | null;
  category: string;
  severity: string;
  comment: string;
  suggestion: string | null;
  replyAudioFileId?: string | null;
  authorName?: string;
  createdAt?: string;
}

export interface TextSegment {
  start: number;
  end: number;
  text: string;
  annotations: AnnotationSpan[];
}

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/**
 * Splits normalized plain text into non-overlapping slices while preserving
 * overlapping annotations cleanly inside each slice's `annotations` array.
 */
export function sliceAnnotatedText(
  rawText: string,
  annotations: AnnotationSpan[],
): { segments: TextSegment[]; detached: AnnotationSpan[] } {
  const text = normalizeLineEndings(rawText);
  if (!text) {
    return { segments: [], detached: annotations.filter((a) => a.audioTimeSec == null) };
  }

  const anchored: AnnotationSpan[] = [];
  const detached: AnnotationSpan[] = [];

  for (const ann of annotations) {
    if (
      ann.startOffset == null ||
      ann.endOffset == null ||
      ann.startOffset < 0 ||
      ann.endOffset > text.length ||
      ann.startOffset >= ann.endOffset
    ) {
      detached.push(ann);
      continue;
    }
    if (ann.quoteText && text.slice(ann.startOffset, ann.endOffset) !== ann.quoteText) {
      detached.push(ann);
      continue;
    }
    anchored.push(ann);
  }

  const boundaries = new Set<number>([0, text.length]);
  for (const ann of anchored) {
    boundaries.add(ann.startOffset as number);
    boundaries.add(ann.endOffset as number);
  }

  const sorted = [...boundaries].sort((a, b) => a - b);
  const segments: TextSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;
    const active = anchored.filter(
      (a) => (a.startOffset as number) <= start && (a.endOffset as number) >= end,
    );
    segments.push({
      start,
      end,
      text: text.slice(start, end),
      annotations: active,
    });
  }

  return { segments, detached };
}

export function formatAudioTime(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function parseAudioTimestampInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes(":")) {
    const parts = trimmed.split(":").map((p) => p.trim());
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (!Number.isFinite(mins) || !Number.isFinite(secs) || mins < 0 || secs < 0 || secs >= 60) {
      return null;
    }
    return Number((mins * 60 + secs).toFixed(1));
  }
  const total = Number(trimmed);
  if (!Number.isFinite(total) || total < 0) return null;
  return Number(total.toFixed(1));
}

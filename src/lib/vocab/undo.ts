import { z } from "zod";

const IsoDateStringSchema = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid date string");

export const BoundedProgressSnapshotSchema = z.object({
  stability: z.number().finite().min(0).max(365_000),
  stabilityFast: z.number().finite().min(0).max(365_000),
  difficulty: z.number().finite().min(0).max(100),
  state: z.number().int().min(0).max(3),
  scheduleStatus: z.enum(["new", "learning", "review", "relearning"]),
  scheduledDays: z.number().finite().min(0).max(36_500),
  learningStep: z.number().int().min(0).max(100),
  reps: z.number().int().min(0).max(100_000),
  lapses: z.number().int().min(0).max(100_000),
  dueAt: IsoDateStringSchema,
  lastReviewAt: IsoDateStringSchema.nullable(),
  isMastered: z.boolean(),
});

export type BoundedProgressSnapshot = z.infer<typeof BoundedProgressSnapshotSchema>;

export type ParsedUndoSnapshot =
  | { kind: "missing" }
  | { kind: "none" }
  | { kind: "snapshot"; data: BoundedProgressSnapshot }
  | { kind: "invalid" };

/**
 * Interprets the server-persisted `VocabReviewLog.previousProgressJson` field:
 * - SQL `null` / `undefined` -> legacy row without a recorded snapshot (do NOT delete user progress)
 * - JSON literal `"null"` -> server explicitly recorded that the card had no prior progress row
 * - JSON object -> validated and strictly bounded FSRS progress snapshot
 */
export function parseUndoProgressSnapshot(
  raw: string | null | undefined,
): ParsedUndoSnapshot {
  if (raw == null) return { kind: "missing" };
  if (raw === "null") return { kind: "none" };
  try {
    const parsedJson: unknown = JSON.parse(raw);
    if (parsedJson === null) return { kind: "none" };
    const validated = BoundedProgressSnapshotSchema.safeParse(parsedJson);
    if (!validated.success) return { kind: "invalid" };
    return { kind: "snapshot", data: validated.data };
  } catch {
    return { kind: "invalid" };
  }
}

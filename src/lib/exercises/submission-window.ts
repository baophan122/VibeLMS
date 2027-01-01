export interface SubmissionWindowInput {
  now: Date;
  role: "ADMIN" | "TEACHER" | "STUDENT" | string;
  openAt: Date | null;
  dueAt: Date | null;
  allowLate: boolean;
  existingStatus?: string | null;
  existingExpiresAt?: Date | null;
  /** Allow finalizing/submitting an expired IN_PROGRESS attempt (auto-submit or late submit after timer end). */
  action?: "save" | "submit";
  /** Grace window in ms for final submit after timer expiry. */
  graceMs?: number;
}

export interface SubmissionWindowResult {
  ok: boolean;
  status?: 400 | 401 | 403 | 404 | 409;
  error?: string;
  /** True when a timed IN_PROGRESS attempt passed expiresAt + graceMs and is finalizing via submit. */
  expiredFreeze?: boolean;
}

/**
 * Enforces assignment availability window (`openAt`), deadline (`dueAt` + `allowLate`),
 * and per-attempt timer (`expiresAt`) server-side for student submissions.
 * Teachers/Admins retain bypass access for previews and testing.
 * Revision-requested attempts remain resubmittable after `dueAt`.
 */
export function checkAssignmentSubmissionWindow(
  input: SubmissionWindowInput,
): SubmissionWindowResult {
  if (input.role !== "STUDENT") {
    return { ok: true };
  }

  const nowMs = input.now.getTime();

  if (input.openAt && nowMs < input.openAt.getTime()) {
    return {
      ok: false,
      status: 403,
      error: "This assignment is not open yet.",
    };
  }

  if (
    input.dueAt &&
    !input.allowLate &&
    nowMs > input.dueAt.getTime() &&
    input.existingStatus !== "REVISION_REQUESTED"
  ) {
    return {
      ok: false,
      status: 403,
      error: "The deadline for this assignment has passed and late submissions are not allowed.",
    };
  }

  if (
    input.existingStatus === "IN_PROGRESS" &&
    input.existingExpiresAt &&
    nowMs > input.existingExpiresAt.getTime() + (input.graceMs ?? 0)
  ) {
    // Allow submitting an expired IN_PROGRESS attempt so timed exams never soft-lock a student,
    // but mark expiredFreeze so callers ignore incoming late answers and grade only saved work.
    if (input.action !== "submit") {
      return {
        ok: false,
        status: 403,
        error: "The time limit for this attempt has expired.",
      };
    }
    return { ok: true, expiredFreeze: true };
  }

  return { ok: true };
}

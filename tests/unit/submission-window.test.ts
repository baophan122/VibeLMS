import { describe, expect, it } from "vitest";
import { checkAssignmentSubmissionWindow } from "@/lib/exercises/submission-window";

describe("checkAssignmentSubmissionWindow", () => {
  const now = new Date("2026-12-28T12:00:00.000Z");

  it("blocks student before openAt", () => {
    const res = checkAssignmentSubmissionWindow({
      now,
      role: "STUDENT",
      openAt: new Date("2026-12-28T13:00:00.000Z"),
      dueAt: null,
      allowLate: true,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
  });

  it("blocks student after dueAt when allowLate is false", () => {
    const res = checkAssignmentSubmissionWindow({
      now,
      role: "STUDENT",
      openAt: null,
      dueAt: new Date("2026-12-28T11:59:59.000Z"),
      allowLate: false,
      existingStatus: "IN_PROGRESS",
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
  });

  it("allows student after dueAt when allowLate is true", () => {
    const res = checkAssignmentSubmissionWindow({
      now,
      role: "STUDENT",
      openAt: null,
      dueAt: new Date("2026-12-28T11:00:00.000Z"),
      allowLate: true,
      existingStatus: "IN_PROGRESS",
    });
    expect(res.ok).toBe(true);
  });

  it("allows student to resubmit REVISION_REQUESTED after dueAt even when allowLate is false", () => {
    const res = checkAssignmentSubmissionWindow({
      now,
      role: "STUDENT",
      openAt: new Date("2026-12-27T00:00:00.000Z"),
      dueAt: new Date("2026-12-28T10:00:00.000Z"),
      allowLate: false,
      existingStatus: "REVISION_REQUESTED",
      existingExpiresAt: new Date("2026-12-28T09:00:00.000Z"),
    });
    expect(res.ok).toBe(true);
  });

  it("blocks student save when IN_PROGRESS attempt expiresAt has passed", () => {
    const res = checkAssignmentSubmissionWindow({
      now,
      role: "STUDENT",
      openAt: null,
      dueAt: new Date("2026-12-29T00:00:00.000Z"),
      allowLate: true,
      existingStatus: "IN_PROGRESS",
      existingExpiresAt: new Date("2026-12-28T11:59:00.000Z"),
      action: "save",
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
  });

  it("allows student to finalize an expired IN_PROGRESS timed attempt via submit with expiredFreeze", () => {
    const res = checkAssignmentSubmissionWindow({
      now,
      role: "STUDENT",
      openAt: null,
      dueAt: new Date("2026-12-29T00:00:00.000Z"),
      allowLate: true,
      existingStatus: "IN_PROGRESS",
      existingExpiresAt: new Date("2026-12-28T11:59:00.000Z"),
      action: "submit",
      graceMs: 15_000,
    });
    expect(res.ok).toBe(true);
    expect(res.expiredFreeze).toBe(true);
  });

  it("does not freeze incoming answers when submit arrives within the grace window", () => {
    const res = checkAssignmentSubmissionWindow({
      now,
      role: "STUDENT",
      openAt: null,
      dueAt: new Date("2026-12-29T00:00:00.000Z"),
      allowLate: true,
      existingStatus: "IN_PROGRESS",
      existingExpiresAt: new Date("2026-12-28T11:59:50.000Z"),
      action: "submit",
      graceMs: 15_000,
    });
    expect(res.ok).toBe(true);
    expect(res.expiredFreeze).toBeUndefined();
  });

  it("allows student inside openAt/dueAt/expiresAt bounds", () => {
    const res = checkAssignmentSubmissionWindow({
      now,
      role: "STUDENT",
      openAt: new Date("2026-12-28T11:00:00.000Z"),
      dueAt: new Date("2026-12-28T15:00:00.000Z"),
      allowLate: false,
      existingStatus: "IN_PROGRESS",
      existingExpiresAt: new Date("2026-12-28T12:30:00.000Z"),
    });
    expect(res.ok).toBe(true);
  });

  it("lets teachers and admins bypass student window restrictions", () => {
    for (const role of ["TEACHER", "ADMIN"] as const) {
      const res = checkAssignmentSubmissionWindow({
        now,
        role,
        openAt: new Date("2026-12-29T00:00:00.000Z"),
        dueAt: new Date("2026-12-27T00:00:00.000Z"),
        allowLate: false,
        existingStatus: "IN_PROGRESS",
        existingExpiresAt: new Date("2026-12-27T00:00:00.000Z"),
      });
      expect(res.ok).toBe(true);
    }
  });
});

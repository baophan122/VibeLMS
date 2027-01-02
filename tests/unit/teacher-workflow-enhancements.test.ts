import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockFileAssetFindMany = vi.fn();
const mockClassroomFindMany = vi.fn();
const mockLearningMaterialFindMany = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    fileAsset: {
      findMany: (...args: unknown[]) => mockFileAssetFindMany(...args),
    },
    classroom: {
      findMany: (...args: unknown[]) => mockClassroomFindMany(...args),
    },
    learningMaterial: {
      findMany: (...args: unknown[]) => mockLearningMaterialFindMany(...args),
    },
  },
}));

import {
  getSubmittedStudentIds,
  isDirectAssignmentActive,
} from "@/lib/exercises/direct-assignments";
import { parseAudioTimestampInput } from "@/lib/grading/annotations";
import { assertOwnedFileAttachments } from "@/lib/storage/ownership";

describe("Active Direct & Group Assignments auto-removal", () => {
  const students = [
    {
      id: "stu-ielts-1",
      isIeltsStudent: true,
      assignedTeacherId: "tch-1",
      classroomTeacherIds: ["tch-1"],
    },
    {
      id: "stu-comm-1",
      isIeltsStudent: false,
      assignedTeacherId: "tch-1",
      classroomTeacherIds: [],
    },
    {
      id: "stu-comm-2",
      isIeltsStudent: false,
      assignedTeacherId: "tch-1",
      classroomTeacherIds: [],
    },
  ];

  it("removes a DIRECT_STUDENT assignment once that student submits", () => {
    expect(
      isDirectAssignmentActive(
        {
          targetScope: "DIRECT_STUDENT",
          targetStudentId: "stu-comm-1",
          submissions: [],
        },
        students,
      ),
    ).toBe(true);

    // Still active while IN_PROGRESS draft
    expect(
      isDirectAssignmentActive(
        {
          targetScope: "DIRECT_STUDENT",
          targetStudentId: "stu-comm-1",
          submissions: [{ studentId: "stu-comm-1", status: "IN_PROGRESS", attemptNumber: 1 }],
        },
        students,
      ),
    ).toBe(true);

    // Removed immediately when SUBMITTED / IN_REVIEW / GRADED
    for (const status of ["SUBMITTED", "IN_REVIEW", "GRADED"]) {
      expect(
        isDirectAssignmentActive(
          {
            targetScope: "DIRECT_STUDENT",
            targetStudentId: "stu-comm-1",
            submissions: [{ studentId: "stu-comm-1", status, attemptNumber: 1 }],
          },
          students,
        ),
      ).toBe(false);
    }

    // Becomes active again if teacher requests revision on latest attempt
    expect(
      isDirectAssignmentActive(
        {
          targetScope: "DIRECT_STUDENT",
          targetStudentId: "stu-comm-1",
          submissions: [
            { studentId: "stu-comm-1", status: "GRADED", attemptNumber: 1 },
            { studentId: "stu-comm-1", status: "REVISION_REQUESTED", attemptNumber: 2 },
          ],
        },
        students,
      ),
    ).toBe(true);
  });

  it("removes group assignments once all eligible students in the target scope have submitted", () => {
    // 1 of 2 communication students submitted -> still active
    expect(
      isDirectAssignmentActive(
        {
          targetScope: "COMMUNICATION_STUDENTS",
          targetStudentId: null,
          assignedById: "tch-1",
          assignedByRole: "TEACHER",
          submissions: [{ studentId: "stu-comm-1", status: "SUBMITTED", attemptNumber: 1 }],
        },
        students,
      ),
    ).toBe(true);

    // 2 of 2 communication students submitted -> automatically removed
    expect(
      isDirectAssignmentActive(
        {
          targetScope: "COMMUNICATION_STUDENTS",
          targetStudentId: null,
          assignedById: "tch-1",
          assignedByRole: "TEACHER",
          submissions: [
            { studentId: "stu-comm-1", status: "SUBMITTED", attemptNumber: 1 },
            { studentId: "stu-comm-2", status: "GRADED", attemptNumber: 1 },
          ],
        },
        students,
      ),
    ).toBe(false);

    // IELTS_STUDENTS (1 eligible student) submitted -> automatically removed
    expect(
      isDirectAssignmentActive(
        {
          targetScope: "IELTS_STUDENTS",
          targetStudentId: null,
          assignedById: "tch-1",
          assignedByRole: "TEACHER",
          submissions: [{ studentId: "stu-ielts-1", status: "SUBMITTED", attemptNumber: 1 }],
        },
        students,
      ),
    ).toBe(false);

    expect(
      Array.from(
        getSubmittedStudentIds([
          { studentId: "s1", status: "SUBMITTED", attemptNumber: 1 },
          { studentId: "s1", status: "REVISION_REQUESTED", attemptNumber: 2 },
          { studentId: "s2", status: "GRADED", attemptNumber: 1 },
        ]),
      ),
    ).toEqual(["s2"]);
  });
});

describe("Audio feedback timestamp parser", () => {
  it("parses mm:ss and raw seconds cleanly and rejects invalid strings", () => {
    expect(parseAudioTimestampInput("00:00")).toBe(0);
    expect(parseAudioTimestampInput("01:25")).toBe(85);
    expect(parseAudioTimestampInput("2:05.5")).toBe(125.5);
    expect(parseAudioTimestampInput("42.75")).toBe(42.8);
    expect(parseAudioTimestampInput("")).toBeNull();
    expect(parseAudioTimestampInput("1:75")).toBeNull();
    expect(parseAudioTimestampInput("-5")).toBeNull();
    expect(parseAudioTimestampInput("abc")).toBeNull();
  });
});

describe("Exercise Builder accessible material attachment check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows teachers to attach accessible Learning Materials owned by another uploader when enabled", async () => {
    mockFileAssetFindMany.mockResolvedValueOnce([]);
    mockClassroomFindMany.mockResolvedValueOnce([{ id: "cls-1" }]);
    mockLearningMaterialFindMany.mockResolvedValueOnce([{ fileAssetId: "mat-file-1" }]);

    await expect(
      assertOwnedFileAttachments(
        { id: "tch-2", role: "TEACHER" },
        ["mat-file-1"],
        [],
        { allowAccessibleMaterials: true },
      ),
    ).resolves.toBeUndefined();

    // Still rejects when material is not accessible (e.g. another teacher's PRIVATE material)
    mockFileAssetFindMany.mockResolvedValueOnce([]);
    mockClassroomFindMany.mockResolvedValueOnce([{ id: "cls-1" }]);
    mockLearningMaterialFindMany.mockResolvedValueOnce([]);

    await expect(
      assertOwnedFileAttachments(
        { id: "tch-2", role: "TEACHER" },
        ["private-file-9"],
        [],
        { allowAccessibleMaterials: true },
      ),
    ).rejects.toThrow(/Forbidden/i);
  });
});

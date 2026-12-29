import { describe, expect, it } from "vitest";
import { AdminPatchUserSchema, validateUserDeletion } from "@/lib/admin/user-management";

describe("admin user management helpers", () => {
  it("prevents self-deletion and deleting the last active admin", () => {
    expect(
      validateUserDeletion({
        actingAdminId: "admin-1",
        targetUserId: "admin-1",
        targetRole: "ADMIN",
        activeAdminCount: 2,
      }),
    ).toEqual({ ok: false, status: 400, error: "You cannot delete your own account" });

    expect(
      validateUserDeletion({
        actingAdminId: "admin-1",
        targetUserId: "admin-2",
        targetRole: "ADMIN",
        activeAdminCount: 1,
      }),
    ).toEqual({
      ok: false,
      status: 400,
      error: "Cannot delete the last active administrator account",
    });

    expect(
      validateUserDeletion({
        actingAdminId: "admin-1",
        targetUserId: "admin-2",
        targetRole: "ADMIN",
        targetIsActive: false,
        activeAdminCount: 1,
      }),
    ).toEqual({ ok: true });

    expect(
      validateUserDeletion({
        actingAdminId: "admin-1",
        targetUserId: "student-1",
        targetRole: "STUDENT",
        activeAdminCount: 1,
      }),
    ).toEqual({ ok: true });
  });

  it("validates profile fields and 0.5-step target bands on edit", () => {
    const valid = AdminPatchUserSchema.safeParse({
      name: "  Minh Tran  ",
      email: "MINH@EXAMPLE.COM",
      bio: "Working on B2 speaking",
      targetBand: 7.5,
      assignedTeacherId: "teacher-1",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.name).toBe("Minh Tran");
      expect(valid.data.email).toBe("minh@example.com");
    }

    const badBand = AdminPatchUserSchema.safeParse({ targetBand: 7.3 });
    expect(badBand.success).toBe(false);

    const badEmail = AdminPatchUserSchema.safeParse({ email: "not-an-email" });
    expect(badEmail.success).toBe(false);
  });
});

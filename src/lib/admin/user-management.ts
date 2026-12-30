import { z } from "zod";
import { BIO_MAX_LENGTH } from "@/lib/auth/profile-access";

export const AdminPatchUserSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80).optional(),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address").optional(),
  role: z.enum(["ADMIN", "TEACHER", "STUDENT"]).optional(),
  isActive: z.boolean().optional(),
  bio: z
    .string()
    .max(BIO_MAX_LENGTH, `Bio must be ${BIO_MAX_LENGTH} characters or fewer`)
    .optional(),
  targetBand: z
    .number()
    .min(4)
    .max(9)
    .refine((v) => Math.round(v * 2) === v * 2, "Target band must be in 0.5 increments")
    .nullable()
    .optional(),
  assignedTeacherId: z.string().min(1).nullable().optional(),
  classroomId: z.string().min(1).nullable().optional(),
  ieltsAccessEnabled: z.boolean().optional(),
  regenerateTeacherCode: z.boolean().optional(),
});

export function validateUserDeletion(params: {
  actingAdminId: string;
  targetUserId: string;
  targetRole: string;
  targetIsActive?: boolean;
  activeAdminCount: number;
}): { ok: true } | { ok: false; status: 400 | 403 | 409; error: string } {
  if (params.actingAdminId === params.targetUserId) {
    return { ok: false, status: 400, error: "You cannot delete your own account" };
  }
  const targetIsActive = params.targetIsActive ?? true;
  if (params.targetRole === "ADMIN" && targetIsActive && params.activeAdminCount <= 1) {
    return {
      ok: false,
      status: 400,
      error: "Cannot delete the last active administrator account",
    };
  }
  return { ok: true };
}

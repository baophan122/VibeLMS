import { prisma } from "@/lib/db";
import { AuthError } from "@/lib/auth/guards";
import { buildVisibleMaterialsWhere } from "@/lib/auth/audience";

/**
 * Ensures a non-ADMIN user may only link FileAsset rows they uploaded
 * (or that are already linked to the resource being edited, or—when
 * `allowAccessibleMaterials` is enabled for teacher curriculum builders—
 * LearningMaterial assets visible to that teacher).
 */
export async function assertOwnedFileAttachments(
  user: { id: string; role: string },
  candidateIds: Array<string | null | undefined>,
  alreadyLinkedIds: Iterable<string> = [],
  options?: { allowAccessibleMaterials?: boolean },
): Promise<void> {
  if (user.role === "ADMIN") return;
  const linkedSet = new Set(alreadyLinkedIds);
  const toVerify = [
    ...new Set(
      candidateIds.filter((id): id is string => Boolean(id) && !linkedSet.has(id as string)),
    ),
  ];
  if (toVerify.length === 0) return;

  const ownedRows = await prisma.fileAsset.findMany({
    where: { id: { in: toVerify }, uploaderId: user.id },
    select: { id: true },
  });
  if (ownedRows.length === toVerify.length) return;

  if (options?.allowAccessibleMaterials && user.role === "TEACHER") {
    const ownedSet = new Set(ownedRows.map((r) => r.id));
    const remainingIds = toVerify.filter((id) => !ownedSet.has(id));
    const taught = await prisma.classroom.findMany({
      where: { teacherId: user.id, isArchived: false },
      select: { id: true },
    });
    const materialAccessWhere = buildVisibleMaterialsWhere(
      { id: user.id, role: "TEACHER" },
      null,
      taught.map((c) => c.id),
    );
    const accessibleMaterials = await prisma.learningMaterial.findMany({
      where: {
        AND: [{ fileAssetId: { in: remainingIds } }, materialAccessWhere],
      },
      select: { fileAssetId: true },
    });
    const accessibleSet = new Set(accessibleMaterials.map((m) => m.fileAssetId));
    if (remainingIds.every((id) => accessibleSet.has(id))) {
      return;
    }
  }

  throw new AuthError(403, "Forbidden: invalid or unauthorized file attachment");
}

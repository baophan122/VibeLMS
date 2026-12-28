import { prisma } from "@/lib/db";
import { AuthError } from "@/lib/auth/guards";

/**
 * Ensures a non-ADMIN user may only link FileAsset rows they uploaded
 * (or that are already linked to the resource being edited).
 */
export async function assertOwnedFileAttachments(
  user: { id: string; role: string },
  candidateIds: Array<string | null | undefined>,
  alreadyLinkedIds: Iterable<string> = [],
): Promise<void> {
  if (user.role === "ADMIN") return;
  const linkedSet = new Set(alreadyLinkedIds);
  const toVerify = [
    ...new Set(
      candidateIds.filter((id): id is string => Boolean(id) && !linkedSet.has(id as string)),
    ),
  ];
  if (toVerify.length === 0) return;

  const ownedCount = await prisma.fileAsset.count({
    where: { id: { in: toVerify }, uploaderId: user.id },
  });
  if (ownedCount !== toVerify.length) {
    throw new AuthError(403, "Forbidden: invalid or unauthorized file attachment");
  }
}

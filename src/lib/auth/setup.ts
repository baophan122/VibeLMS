import { prisma } from "@/lib/db";

/**
 * First-run admin setup is allowed strictly when no user accounts exist yet.
 */
export function canRunInitialSetup(userCount: number): boolean {
  return userCount === 0;
}

export async function needsInitialSetup(): Promise<boolean> {
  try {
    const count = await prisma.user.count();
    return canRunInitialSetup(count);
  } catch {
    return false;
  }
}

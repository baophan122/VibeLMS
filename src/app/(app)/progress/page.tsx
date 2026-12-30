import { redirect } from "next/navigation";
import { requireUserPage } from "@/lib/auth/guards";

/**
 * Unified with /profile — redirect any existing /progress bookmarks or links
 * directly to the student's profile & analytics overview.
 */
export default async function StudentProgressRedirectPage() {
  const user = await requireUserPage();
  redirect(`/profile/${user.id}`);
}

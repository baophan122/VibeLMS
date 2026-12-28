import { redirect } from "next/navigation";
import { requireUserPage } from "@/lib/auth/guards";

export default async function MyProfileRedirectPage() {
  const user = await requireUserPage();
  redirect(`/profile/${user.id}`);
}

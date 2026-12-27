import { requireRolePage } from "@/lib/auth/guards";
import { IeltsTestBuilder } from "@/components/ielts/IeltsTestBuilder";

export default async function NewIeltsTestPage() {
  await requireRolePage(["TEACHER", "ADMIN"]);
  return <IeltsTestBuilder />;
}

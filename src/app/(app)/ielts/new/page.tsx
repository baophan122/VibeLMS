import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getTeacherStudents } from "@/lib/auth/student-category";
import { getServerMessages } from "@/lib/i18n/server";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { IeltsTestBuilder } from "@/components/ielts/IeltsTestBuilder";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.ielts.createTestTitle };
}

export default async function NewIeltsTestPage() {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const [classrooms, students, settings] = await Promise.all([
    prisma.classroom.findMany({
      where:
        user.role === "ADMIN"
          ? { isArchived: false, isIeltsClass: true }
          : { teacherId: user.id, isArchived: false, isIeltsClass: true },
      orderBy: { title: "asc" },
      select: { id: true, title: true, isIeltsClass: true },
    }),
    getTeacherStudents(user),
    getSiteSettings(),
  ]);
  return (
    <IeltsTestBuilder
      classrooms={classrooms}
      students={students}
      transcriptionEnabled={settings.enableAudioTranscription}
    />
  );
}

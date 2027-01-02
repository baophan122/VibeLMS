import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getTeacherStudents } from "@/lib/auth/student-category";
import { getServerMessages } from "@/lib/i18n/server";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getDriveStatusSummary } from "@/lib/storage/gdrive-config";
import { ExerciseBuilder } from "@/components/exercises/ExerciseBuilder";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.exercises.newExercise };
}

export default async function NewExercisePage() {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const [classrooms, students, driveStatus, settings] = await Promise.all([
    prisma.classroom.findMany({
      where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
      orderBy: { title: "asc" },
      select: { id: true, title: true, isIeltsClass: true },
    }),
    getTeacherStudents(user),
    getDriveStatusSummary(),
    getSiteSettings(),
  ]);
  return (
    <ExerciseBuilder
      mode="create"
      classrooms={classrooms}
      students={students}
      transcriptionEnabled={settings.enableAudioTranscription}
      driveConfig={{
        enabled: driveStatus.enabled && driveStatus.connected && Boolean(driveStatus.documentsFolderId),
        thresholdMb: driveStatus.thresholdMb,
        maxUploadSizeMb: driveStatus.maxUploadSizeMb,
      }}
    />
  );
}

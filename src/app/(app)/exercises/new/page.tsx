import { requireRolePage } from "@/lib/auth/guards";
import { ExerciseBuilder } from "@/components/exercises/ExerciseBuilder";

export default async function NewExercisePage() {
  await requireRolePage(["TEACHER", "ADMIN"]);
  return <ExerciseBuilder mode="create" />;
}

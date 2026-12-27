import Link from "next/link";
import { Plus, BookOpen, FileText } from "lucide-react";
import { Badge, Card } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { EmptyState, PageHeader, SkillBadge } from "@/components/ui";
import { formatDateShort } from "@/lib/utils";

export default async function ExercisesPage() {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const exercises = await prisma.exercise.findMany({
    where: user.role === "ADMIN" ? {} : { authorId: user.id },
    orderBy: { updatedAt: "desc" },
    include: {
      groups: { select: { _count: { select: { questions: true } } } },
      _count: { select: { assignments: true } },
    },
  });

  return (
    <div>
      <PageHeader
        eyebrow="Curriculum Library"
        title="Exercises"
        subtitle="Create reusable drills, writing workshops, and downloadable PDF worksheets to assign across classrooms."
        actions={
          <Link
            href="/exercises/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4E89] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#173D6B]"
          >
            <Plus className="h-4 w-4" />
            New Exercise
          </Link>
        }
      />

      {exercises.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="Your exercise library is empty"
          description="Build your first auto-graded drill, writing prompt, or bulk-import questions from CSV/JSON."
          action={
            <Link
              href="/exercises/new"
              className="rounded-lg bg-[#1D4E89] px-4 py-2 text-sm font-semibold text-white"
            >
              Create Exercise
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {exercises.map((ex) => {
            const qCount = ex.groups.reduce((s, g) => s + g._count.questions, 0);
            return (
              <Card key={ex.id} variation="outlined" padding="1.25rem">
                <div className="flex items-start justify-between gap-2">
                  <SkillBadge skill={ex.skill} />
                  {ex.isWorksheet && (
                    <Badge size="small" variation="success">
                      <FileText className="mr-1 h-3 w-3" /> Worksheet
                    </Badge>
                  )}
                </div>
                <h3 className="mt-3 text-base font-extrabold text-vibe-ink">{ex.title}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-vibe-sub">
                  {ex.description || "Custom English exercise"}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-vibe-border pt-3 text-xs text-vibe-sub">
                  <span className="font-mono">
                    {qCount} Qs · {ex._count.assignments} assigned
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-vibe-dim">
                      {formatDateShort(ex.updatedAt)}
                    </span>
                    <Link
                      href={`/exercises/${ex.id}/edit`}
                      className="font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]"
                    >
                      Edit
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

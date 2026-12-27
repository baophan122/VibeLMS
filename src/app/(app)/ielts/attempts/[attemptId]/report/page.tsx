import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Award, CheckCircle2, XCircle, Clock, FileDown, History } from "lucide-react";
import { Badge, Card, Heading, Text } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import {
  ANNOTATION_CATEGORIES,
  SPEAKING_RUBRIC,
  WRITING_TASK_1_RUBRIC,
  WRITING_TASK_2_RUBRIC,
} from "@/lib/ielts/rubrics";
import { AnnotatedTextWorkspace, AudioTimestampFeedback } from "@/components/grading/AnnotationWorkspace";
import { RubricPanel } from "@/components/grading/RubricPanel";
import { CriterionBarChart, SkillRadarChart } from "@/components/charts/AnalyticsCharts";
import { PrintReportButton } from "@/components/ielts/PrintReportButton";
import { StatusBadge } from "@/components/ui";
import { formatDateTime } from "@/lib/utils";

export default async function IeltsReportPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await requireUserPage();
  const { attemptId } = await params;

  const attempt = await prisma.ieltsAttempt.findUnique({
    where: { id: attemptId },
    include: {
      student: { select: { name: true, email: true } },
      correctedFile: { select: { id: true, originalName: true } },
      assignment: {
        select: { showAnswerKey: true, classroom: { select: { teacherId: true } } },
      },
      test: {
        include: {
          sections: {
            orderBy: { orderIndex: "asc" },
            include: {
              groups: {
                orderBy: { orderIndex: "asc" },
                include: { questions: { orderBy: { orderIndex: "asc" } } },
              },
            },
          },
        },
      },
      responses: {
        include: { fileAsset: { select: { id: true, originalName: true } } },
      },
      annotations: { orderBy: { createdAt: "asc" } },
      revisions: {
        orderBy: { createdAt: "desc" },
        include: { grader: { select: { name: true } } },
      },
    },
  });

  if (!attempt) notFound();
  const isOwner = attempt.studentId === user.id;
  const isTeacher =
    user.role === "ADMIN" ||
    attempt.test.authorId === user.id ||
    attempt.assignment?.classroom.teacherId === user.id;
  if (!isOwner && !isTeacher) notFound();

  const revealKey =
    isTeacher ||
    (attempt.status === "GRADED" && (attempt.assignment?.showAnswerKey ?? true)) ||
    attempt.mode === "PRACTICE";

  const rubrics = safeJsonParse<{
    task1?: Record<string, number> | null;
    task2?: Record<string, number> | null;
    speaking?: Record<string, number> | null;
  }>(attempt.rubricScoresJson, {});

  const respMap = new Map(attempt.responses.map((r) => [r.questionId, r]));
  const annList = attempt.annotations.map((a) => ({
    id: a.id,
    targetKey: a.targetKey,
    startOffset: a.startOffset,
    endOffset: a.endOffset,
    quoteText: a.quoteText,
    audioTimeSec: a.audioTimeSec,
    category: a.category,
    severity: a.severity,
    comment: a.comment,
    suggestion: a.suggestion,
  }));

  const categoryCounts = new Map<string, number>();
  for (const a of annList) {
    categoryCounts.set(a.category, (categoryCounts.get(a.category) ?? 0) + 1);
  }

  const radarData = [
    { skill: "Listening", band: attempt.listeningBand ?? 0 },
    { skill: "Reading", band: attempt.readingBand ?? 0 },
    { skill: "Writing", band: attempt.writingBand ?? 0 },
    { skill: "Speaking", band: attempt.speakingBand ?? 0 },
  ];

  const criterionComparison =
    rubrics.task1 || rubrics.task2 || rubrics.speaking
      ? [
          {
            criterion: "TA/TR/FC",
            task1: rubrics.task1?.taskAchievement ?? null,
            task2: rubrics.task2?.taskAchievement ?? null,
            speaking: rubrics.speaking?.fluencyCoherence ?? null,
          },
          {
            criterion: "CC",
            task1: rubrics.task1?.coherenceCohesion ?? null,
            task2: rubrics.task2?.coherenceCohesion ?? null,
            speaking: null,
          },
          {
            criterion: "Lexical",
            task1: rubrics.task1?.lexicalResource ?? null,
            task2: rubrics.task2?.lexicalResource ?? null,
            speaking: rubrics.speaking?.lexicalResource ?? null,
          },
          {
            criterion: "Grammar",
            task1: rubrics.task1?.grammaticalRange ?? null,
            task2: rubrics.task2?.grammaticalRange ?? null,
            speaking: rubrics.speaking?.grammaticalRange ?? null,
          },
          {
            criterion: "Pronunc.",
            task1: null,
            task2: null,
            speaking: rubrics.speaking?.pronunciation ?? null,
          },
        ]
      : [];

  const writingSection = attempt.test.sections.find((s) => s.skill === "WRITING");
  const speakingSection = attempt.test.sections.find((s) => s.skill === "SPEAKING");
  const objectiveSections = attempt.test.sections.filter(
    (s) => s.skill === "LISTENING" || s.skill === "READING",
  );

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/ielts"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to IELTS Practice
        </Link>
        <div className="flex items-center gap-2">
          <PrintReportButton />
          {isTeacher && (
            <Link
              href={`/grading/ielts/${attempt.id}`}
              className="rounded-lg bg-[#1D4E89] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Open in Grading Studio
            </Link>
          )}
        </div>
      </div>

      {/* TRF-Style Official Summary Card */}
      <Card variation="outlined" padding="0" className="overflow-hidden">
        <div className="bg-gradient-to-r from-[#1D4E89] to-[#0E7490] px-6 py-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest opacity-85">
                <Award className="h-4 w-4" />
                VibeLMS Test Report Form (Simulation)
              </div>
              <h1 className="mt-1 text-2xl font-extrabold">{attempt.test.title}</h1>
              <div className="mt-1 text-xs opacity-85">
                Candidate: <strong>{attempt.student.name}</strong> ({attempt.student.email}) ·{" "}
                {attempt.test.module === "ACADEMIC" ? "Academic" : "General Training"} ·{" "}
                Submitted {formatDateTime(attempt.submittedAt)}
              </div>
            </div>
            <div className="rounded-xl bg-white/15 px-5 py-3 text-center backdrop-blur">
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                Overall Band
              </div>
              <div className="font-mono text-4xl font-extrabold">
                {attempt.overallBand != null ? attempt.overallBand.toFixed(1) : "—"}
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-4 p-6 sm:grid-cols-4">
          {[
            {
              label: "Listening",
              band: attempt.listeningBand,
              raw: attempt.listeningRaw != null ? `${attempt.listeningRaw}/40` : null,
            },
            {
              label: "Reading",
              band: attempt.readingBand,
              raw: attempt.readingRaw != null ? `${attempt.readingRaw}/40` : null,
            },
            {
              label: "Writing",
              band: attempt.writingBand,
              raw:
                attempt.writingT1Band != null || attempt.writingT2Band != null
                  ? `T1:${attempt.writingT1Band?.toFixed(1) ?? "—"} · T2:${attempt.writingT2Band?.toFixed(1) ?? "—"}`
                  : null,
            },
            {
              label: "Speaking",
              band: attempt.speakingBand,
              raw: attempt.status !== "GRADED" ? "Pending review" : "4 criteria",
            },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-vibe-border bg-vibe-canvas p-4 text-center">
              <div className="text-xs font-bold uppercase tracking-wider text-vibe-sub">{item.label}</div>
              <div className="mt-1 font-mono text-3xl font-extrabold text-[#1D4E89] dark:text-[#60A5FA]">
                {item.band != null ? item.band.toFixed(1) : "—"}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-vibe-dim">{item.raw ?? "—"}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border bg-vibe-canvas px-6 py-3">
          <StatusBadge status={attempt.status} />
          {attempt.status !== "GRADED" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <Clock className="h-3.5 w-3.5" />
              Listening &amp; Reading are auto-scored. Writing &amp; Speaking bands publish once your teacher completes grading.
            </span>
          )}
          {attempt.correctedFile && (
            <a
              href={`/api/files/${attempt.correctedFile.id}`}
              target="_blank"
              rel="noreferrer"
              className="no-print inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4E89] underline"
            >
              <FileDown className="h-3.5 w-3.5" /> Annotated File ({attempt.correctedFile.originalName})
            </a>
          )}
        </div>
      </Card>

      {/* Annotation Category Summary Pills */}
      {annList.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-vibe-dim">
            Teacher Notes Summary:
          </span>
          {ANNOTATION_CATEGORIES.filter((c) => (categoryCounts.get(c.key) ?? 0) > 0).map((c) => (
            <span
              key={c.key}
              className="rounded-full px-3 py-1 text-xs font-bold"
              style={{ backgroundColor: c.bg, color: c.color }}
            >
              {c.label}: {categoryCounts.get(c.key)}
            </span>
          ))}
        </div>
      )}

      {/* Visual Profile & Criterion Breakdown */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card variation="outlined" padding="1.25rem">
          <Heading level={5} className="mb-2 font-bold">
            4-Skill Profile
          </Heading>
          <SkillRadarChart data={radarData} />
        </Card>
        <Card variation="outlined" padding="1.25rem" className="lg:col-span-2">
          <Heading level={5} className="mb-2 font-bold">
            {criterionComparison.length > 0
              ? "Criterion Comparison (TA/CC/LR/GRA)"
              : "Examiner Summary & Next Steps"}
          </Heading>
          {criterionComparison.length > 0 ? (
            <CriterionBarChart data={criterionComparison} />
          ) : (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-vibe-sub">
              {attempt.overallFeedback ||
                "Your teacher has not published summary feedback yet. Once reviewed, targeted advice and inline annotations will appear here."}
            </p>
          )}
        </Card>
      </div>

      {attempt.overallFeedback && criterionComparison.length > 0 && (
        <Card variation="outlined" padding="1.25rem">
          <div className="text-xs font-bold uppercase tracking-wider text-[#0E7490]">
            Examiner Summary &amp; Next Steps
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-vibe-ink">
            {attempt.overallFeedback}
          </p>
        </Card>
      )}

      {/* Annotated Writing Review */}
      {writingSection && (
        <div className="space-y-5">
          <Heading level={4} className="font-bold">
            Writing Review &amp; Inline Annotations
          </Heading>
          {writingSection.groups.flatMap((g, gi) =>
            g.questions.map((q) => {
              const resp = respMap.get(q.id);
              const taskRubric = gi === 0 ? rubrics.task1 : rubrics.task2;
              const taskBand = gi === 0 ? attempt.writingT1Band : attempt.writingT2Band;
              return (
                <div key={q.id} className="grid gap-5 lg:grid-cols-3">
                  <Card variation="outlined" padding="1.25rem" className="lg:col-span-2">
                    <Heading level={5} className="mb-2 font-bold">
                      {g.title}
                    </Heading>
                    <AnnotatedTextWorkspace
                      text={resp?.responseText ?? ""}
                      targetKey={`writing:${q.id}`}
                      annotations={annList}
                      editable={false}
                    />
                  </Card>
                  <div>
                    {taskRubric ? (
                      <RubricPanel
                        title={gi === 0 ? "Task 1 Rubric" : "Task 2 Rubric"}
                        criteria={gi === 0 ? WRITING_TASK_1_RUBRIC : WRITING_TASK_2_RUBRIC}
                        scores={taskRubric}
                        computedBand={taskBand}
                        readOnly
                      />
                    ) : (
                      <Card variation="outlined" padding="1rem">
                        <Text variation="tertiary" fontSize="0.82rem">
                          Rubric scores pending teacher review.
                        </Text>
                      </Card>
                    )}
                  </div>
                </div>
              );
            }),
          )}
        </div>
      )}

      {/* Speaking Audio & Timestamp Notes */}
      {speakingSection && (
        <div className="space-y-4">
          <Heading level={4} className="font-bold">
            Speaking Responses &amp; Timestamped Notes
          </Heading>
          <div className="grid gap-5 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              {speakingSection.groups.flatMap((g) =>
                g.questions.map((q) => {
                  const resp = respMap.get(q.id);
                  if (!resp?.fileAsset) return null;
                  return (
                    <AudioTimestampFeedback
                      key={q.id}
                      audioFileId={resp.fileAsset.id}
                      targetKey={`speaking:${q.id}`}
                      label={`${g.title} — ${q.prompt}`}
                      annotations={annList}
                      editable={false}
                    />
                  );
                }),
              )}
              {!speakingSection.groups.some((g) =>
                g.questions.some((q) => respMap.get(q.id)?.fileAsset),
              ) && (
                <Card variation="outlined" padding="1rem">
                  <Text variation="tertiary" fontSize="0.85rem">
                    No audio recordings attached to this attempt.
                  </Text>
                </Card>
              )}
            </div>
            <div>
              {rubrics.speaking && (
                <RubricPanel
                  title="Speaking Rubric"
                  criteria={SPEAKING_RUBRIC}
                  scores={rubrics.speaking}
                  computedBand={attempt.speakingBand}
                  readOnly
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Objective Accuracy Breakdown & Answer Review */}
      {revealKey && objectiveSections.length > 0 && (
        <div className="space-y-4">
          <Heading level={4} className="font-bold">
            Listening &amp; Reading Answer Review
          </Heading>
          {objectiveSections.map((sec) => (
            <Card key={sec.id} variation="outlined" padding="1.25rem">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <Heading level={5} className="font-bold">
                  {sec.skill}
                </Heading>
                <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                  Band{" "}
                  {sec.skill === "LISTENING"
                    ? attempt.listeningBand?.toFixed(1) ?? "—"
                    : attempt.readingBand?.toFixed(1) ?? "—"}
                </Badge>
              </div>

              {/* Per-Group Accuracy Bars */}
              <div className="mb-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {sec.groups.map((g) => {
                  const total = g.questions.length;
                  const right = g.questions.filter((q) => {
                    const r = respMap.get(q.id);
                    const score = r?.overrideScore ?? r?.autoScore ?? 0;
                    return score >= q.points;
                  }).length;
                  const pct = total > 0 ? Math.round((right / total) * 100) : 0;
                  return (
                    <div key={g.id} className="rounded-lg border border-vibe-border bg-vibe-canvas p-2.5">
                      <div className="truncate text-[11px] font-bold text-vibe-sub">{g.title}</div>
                      <div className="mt-1 flex items-center justify-between font-mono text-xs font-bold">
                        <span>{right}/{total}</span>
                        <span className={pct >= 70 ? "text-emerald-600" : pct >= 50 ? "text-amber-600" : "text-red-600"}>
                          {pct}%
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-vibe-muted">
                        <div
                          className={`h-full ${pct >= 70 ? "bg-emerald-600" : pct >= 50 ? "bg-amber-500" : "bg-red-500"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {sec.groups.flatMap((g) =>
                  g.questions.map((q) => {
                    const r = respMap.get(q.id);
                    const effScore = r?.overrideScore ?? r?.autoScore ?? 0;
                    const ok = effScore >= q.points;
                    const acc = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
                    return (
                      <div
                        key={q.id}
                        className={`rounded-lg border p-2.5 text-xs ${
                          ok
                            ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30"
                            : "border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30"
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold">
                          <span className="font-mono">
                            Q{q.questionNumber}
                            {r?.overrideScore != null && (
                              <span className="ml-1 text-[9px] text-amber-700">(adj)</span>
                            )}
                          </span>
                          {ok ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-red-600" />
                          )}
                        </div>
                        <div className="mt-1 truncate text-vibe-sub">
                          You: {r?.responseText || "—"}
                        </div>
                        {!ok && acc.length > 0 && (
                          <div className="mt-0.5 truncate font-semibold text-emerald-700 dark:text-emerald-400">
                            Key: {acc[0]}
                          </div>
                        )}
                      </div>
                    );
                  }),
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Grade Revision History */}
      {attempt.revisions.length > 0 && (
        <Card variation="outlined" padding="1.25rem">
          <Heading level={6} className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
            <History className="h-3.5 w-3.5" /> Report History
          </Heading>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {attempt.revisions.map((r) => (
              <div key={r.id} className="rounded-lg border border-vibe-border bg-vibe-canvas p-3 text-xs">
                <div className="font-bold">{r.action.replace(/_/g, " ")}</div>
                <div className="text-vibe-dim">
                  {r.grader.name} · {formatDateTime(r.createdAt)}
                </div>
                {r.note && <div className="mt-1 text-vibe-sub">{r.note}</div>}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

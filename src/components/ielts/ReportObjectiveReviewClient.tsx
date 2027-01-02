"use client";

import { useMemo, useState } from "react";
import { Badge, Card, Heading } from "@aws-amplify/ui-react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Flag,
  Headphones,
  MinusCircle,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatOptionAnswerDisplay } from "@/lib/ielts/exam-policy";
import {
  formatQuestionNumberTag,
  getQuestionNumberSpan,
} from "@/lib/ielts/question-numbering";
import { PracticeListeningPlayer } from "./PracticeListeningPlayer";
import {
  MistakeRetryModal,
  type RetryQuestionItem,
} from "@/components/exercises/MistakeRetryModal";
import { MarkdownContent } from "@/components/ui/MarkdownContent";
import { stripMarkdownInline } from "@/lib/markdown/parse-markdown";

export interface ReportObjectiveQuestion {
  id: string;
  questionNumber: number | null;
  groupId?: string;
  groupTitle: string;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  acceptedAnswers: string[];
  maxWords: number | null;
  points: number;
  earnedScore?: number;
  explanation: string | null;
  ok: boolean;
  flagged: boolean;
  overridden: boolean;
  userAnswer: string;
  expectedAnswer: string | null;
}

export interface ReportAudioTrack {
  id: string;
  label: string;
  originalName: string;
  hasSyncedTranscript: boolean;
}

export interface ReportObjectiveSection {
  id: string;
  skill: string;
  band: number | null;
  transcript?: string | null;
  audioTracks?: ReportAudioTrack[];
  vocabEnabled?: boolean;
  groups: Array<{
    id: string;
    title: string;
    right: number;
    total: number;
  }>;
  questions: ReportObjectiveQuestion[];
}

export function ReportObjectiveReviewClient({
  sections,
}: {
  sections: ReportObjectiveSection[];
}) {
  const { t } = useLocale();
  const [filter, setFilter] = useState<"ALL" | "WRONG" | "FLAGGED">("ALL");
  const [detailedView, setDetailedView] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [openTranscripts, setOpenTranscripts] = useState<Record<string, boolean>>({});
  const [activeAudioBySection, setActiveAudioBySection] = useState<Record<string, number>>({});
  const [retryOpen, setRetryOpen] = useState(false);

  const missedRetryItems = useMemo<RetryQuestionItem[]>(
    () =>
      sections.flatMap((sec) =>
        sec.questions
          .filter((q) => !q.ok && q.acceptedAnswers.length > 0)
          .map((q) => ({
            id: q.id,
            questionNumber: q.questionNumber,
            groupTitle: q.groupTitle,
            type: q.type,
            prompt: q.prompt,
            options: q.options,
            acceptedAnswers: q.acceptedAnswers,
            maxWords: q.maxWords,
            points: q.points,
            explanation: q.explanation,
            previousAnswer: q.userAnswer,
            expectedDisplay: q.expectedAnswer,
          })),
      ),
    [sections],
  );

  function toggleQuestion(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level={4} className="font-bold">
          {t.ielts.objectiveReviewTitle}
        </Heading>
        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "ALL", label: t.ielts.filterAll },
                { key: "WRONG", label: t.ielts.filterWrong },
                { key: "FLAGGED", label: t.ielts.filterFlagged },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`vibe-pill ${filter === f.key ? "vibe-pill-active" : ""}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div
            className="vibe-segmented"
            role="group"
            aria-label={`${t.ielts.compactViewBtn} / ${t.ielts.detailedViewBtn}`}
          >
            <button
              type="button"
              aria-pressed={!detailedView}
              onClick={() => setDetailedView(false)}
              className={`vibe-segmented-btn ${!detailedView ? "vibe-segmented-btn-active" : ""}`}
            >
              {t.ielts.compactViewBtn}
            </button>
            <button
              type="button"
              aria-pressed={detailedView}
              onClick={() => setDetailedView(true)}
              className={`vibe-segmented-btn ${detailedView ? "vibe-segmented-btn-active" : ""}`}
            >
              {t.ielts.detailedViewBtn}
            </button>
          </div>
          {missedRetryItems.length > 0 && (
            <button
              type="button"
              onClick={() => setRetryOpen(true)}
              className="vibe-btn-primary vibe-btn-sm"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.reports.retryMissedBtn} ({missedRetryItems.length})
            </button>
          )}
        </div>
      </div>

      {sections.map((sec) => {
        const shown = sec.questions.filter((q) => {
          if (filter === "WRONG") return !q.ok;
          if (filter === "FLAGGED") return q.flagged;
          return true;
        });
        const transcriptOpen = Boolean(openTranscripts[sec.id]);
        const audioTracks = sec.skill === "LISTENING" ? (sec.audioTracks ?? []) : [];
        const hasAudioTracks = audioTracks.length > 0;
        const activeTrackIdx = Math.min(
          activeAudioBySection[sec.id] ?? 0,
          Math.max(0, audioTracks.length - 1),
        );
        const activeTrack = hasAudioTracks ? audioTracks[activeTrackIdx] : null;

        return (
          <Card key={sec.id} variation="outlined" padding="1.25rem">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Heading level={5} className="font-bold">
                  {sec.skill === "LISTENING" ? t.ielts.skillListening : t.ielts.skillReading}
                </Heading>
                {sec.skill === "LISTENING" && !hasAudioTracks && sec.transcript && (
                  <button
                    type="button"
                    aria-expanded={transcriptOpen}
                    onClick={() =>
                      setOpenTranscripts((prev) => ({ ...prev, [sec.id]: !prev[sec.id] }))
                    }
                    className="vibe-btn-secondary vibe-btn-sm no-print"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {transcriptOpen ? t.ielts.hideTranscript : t.ielts.showTranscript}
                  </button>
                )}
              </div>
              <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                {t.reports.bandPrefix} {sec.band != null ? sec.band.toFixed(1) : "—"}
              </Badge>
            </div>

            {hasAudioTracks && activeTrack && (
              <div className="no-print mb-4 space-y-2.5">
                {audioTracks.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                      <Headphones className="h-3.5 w-3.5" />
                      {t.reports.listeningAudioReview}:
                    </span>
                    {audioTracks.map((tr, idx) => (
                      <button
                        key={`${tr.id}-${idx}`}
                        type="button"
                        aria-pressed={idx === activeTrackIdx}
                        onClick={() =>
                          setActiveAudioBySection((prev) => ({ ...prev, [sec.id]: idx }))
                        }
                        className={`vibe-pill ${idx === activeTrackIdx ? "vibe-pill-active" : ""}`}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>
                )}
                <PracticeListeningPlayer
                  key={`${activeTrack.id}-${activeTrackIdx}`}
                  title={activeTrack.label}
                  audioFile={activeTrack}
                  fallbackTranscript={sec.transcript}
                  fallbackTranscriptLabel={audioTracks.length > 1 ? t.ielts.combinedTranscriptLabel : null}
                  vocabEnabled={sec.vocabEnabled ?? true}
                  embedded
                />
              </div>
            )}

            {sec.skill === "LISTENING" && !hasAudioTracks && sec.transcript && transcriptOpen && (
              <div className="mb-4 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 text-xs leading-relaxed text-vibe-ink">
                {sec.transcript}
              </div>
            )}

            {(() => {
              const matchedIds = new Set<string>();
              const groupedBuckets = sec.groups.map((g) => {
                const questions = shown.filter((q) => {
                  const belongs = q.groupId ? q.groupId === g.id : q.groupTitle === g.title;
                  if (belongs) matchedIds.add(q.id);
                  return belongs;
                });
                return { group: g, questions };
              });
              const ungroupedQuestions = shown.filter((q) => !matchedIds.has(q.id));

              const groupColsClass =
                groupedBuckets.length <= 1
                  ? ""
                  : groupedBuckets.length === 2
                    ? "md:grid-cols-2"
                    : groupedBuckets.length === 3
                      ? "md:grid-cols-3"
                      : "sm:grid-cols-2 lg:grid-cols-4";

              const renderGroupHeader = (g: ReportObjectiveSection["groups"][number]) => {
                const pct = g.total > 0 ? Math.round((g.right / g.total) * 100) : 0;
                return (
                  <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-2.5">
                    <div
                      className="truncate text-[11px] font-bold text-vibe-sub"
                      title={g.title}
                    >
                      {g.title}
                    </div>
                    <div className="mt-1 flex items-center justify-between font-tabular text-xs font-bold">
                      <span>
                        {t.ielts.marksEarnedLabel
                          .replace("{earned}", String(g.right))
                          .replace("{total}", String(g.total))}
                      </span>
                      <span
                        className={`font-mono ${
                          pct >= 70
                            ? "text-emerald-600 dark:text-emerald-400"
                            : pct >= 50
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>
                    <progress
                      className="vibe-progress mt-1.5 w-full"
                      value={pct}
                      max={100}
                      aria-label={`${g.title}: ${pct}%`}
                      style={
                        {
                          blockSize: "0.375rem",
                          "--progress-bar-fill":
                            pct >= 70 ? "#059669" : pct >= 50 ? "#f59e0b" : "#ef4444",
                        } as React.CSSProperties
                      }
                    />
                  </div>
                );
              };

              const renderQuestionCard = (q: ReportObjectiveQuestion) => {
                const isExpanded = detailedView || Boolean(expandedIds[q.id]);
                const span = getQuestionNumberSpan(q, q.questionNumber ?? 1);
                const earnedScore =
                  typeof q.earnedScore === "number" ? q.earnedScore : q.ok ? q.points : 0;
                const displayEarned = Math.round(earnedScore * 100) / 100;
                const isPartial =
                  !q.ok && q.points > 1 && earnedScore > 0 && earnedScore < q.points;
                const cardClasses = `w-full rounded-lg border p-2.5 text-left text-xs transition ${
                  !detailedView ? "cursor-pointer hover:shadow-xs" : ""
                } ${
                  q.ok
                    ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30"
                    : isPartial
                      ? "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30"
                      : "border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30"
                }`;
                const innerContent = (
                  <>
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span className="font-tabular inline-flex flex-wrap items-center gap-1.5">
                        <span>{formatQuestionNumberTag(span.label, t.ielts.questionNumberTag)}</span>
                        {isPartial && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 font-tabular text-[10px] font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                            <span>{t.ielts.partialCreditBadge}</span>
                            <span className="font-mono">
                              {displayEarned}/{q.points}
                            </span>
                          </span>
                        )}
                        {q.flagged && (
                          <Flag className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                        )}
                        {q.overridden && (
                          <span className="font-sans text-[9px] text-amber-700 dark:text-amber-300">
                            ({t.ielts.adjustedShort})
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        {q.ok && q.points > 1 && (
                          <span className="font-mono font-tabular text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {displayEarned}/{q.points}
                          </span>
                        )}
                        {q.ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : isPartial ? (
                          <MinusCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                        )}
                        {!detailedView &&
                          (isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-vibe-dim" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-vibe-dim" />
                          ))}
                      </span>
                    </div>

                    {isExpanded && q.prompt && (
                      <div className="mt-1.5 break-words text-xs font-medium text-vibe-ink">
                        <MarkdownContent content={q.prompt} inline />
                      </div>
                    )}

                    <div
                      className={`mt-1 text-vibe-sub ${
                        isExpanded
                          ? "break-words"
                          : "truncate print:overflow-visible print:whitespace-normal"
                      }`}
                    >
                      <strong className="font-semibold">{t.ielts.youPrefix}:</strong>{" "}
                      {isExpanded ? (
                        <MarkdownContent
                          content={formatOptionAnswerDisplay(q.userAnswer, q.options) || "—"}
                          inline
                        />
                      ) : (
                        stripMarkdownInline(q.userAnswer) || "—"
                      )}
                    </div>
                    {!q.ok && q.expectedAnswer && (
                      <div
                        className={`mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400 ${
                          isExpanded
                            ? "break-words"
                            : "truncate print:overflow-visible print:whitespace-normal"
                        }`}
                      >
                        {t.ielts.keyPrefix}:{" "}
                        {isExpanded ? (
                          <MarkdownContent
                            content={formatOptionAnswerDisplay(q.expectedAnswer, q.options)}
                            inline
                          />
                        ) : (
                          stripMarkdownInline(q.expectedAnswer)
                        )}
                      </div>
                    )}
                    {isExpanded && q.explanation && (
                      <div className="mt-2 rounded-md border border-vibe-border bg-vibe-surface/80 px-2.5 py-1.5 text-[11px] leading-relaxed text-vibe-sub">
                        <span className="font-bold text-vibe-ink">
                          {t.ielts.explanationLabel}:{" "}
                        </span>
                        <MarkdownContent content={q.explanation} inline />
                      </div>
                    )}
                  </>
                );

                return detailedView ? (
                  <div key={q.id} className={cardClasses}>
                    {innerContent}
                  </div>
                ) : (
                  <button
                    key={q.id}
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleQuestion(q.id)}
                    className={cardClasses}
                  >
                    {innerContent}
                  </button>
                );
              };

              if (shown.length === 0) {
                return (
                  <>
                    <div className={`mb-3 grid gap-2.5 ${groupColsClass}`}>
                      {groupedBuckets.map(({ group }) => (
                        <div key={group.id} className="min-w-0">
                          {renderGroupHeader(group)}
                        </div>
                      ))}
                    </div>
                    <p className="py-3 text-center text-xs text-vibe-sub">
                      {t.ielts.noMatchingItemsFilter}
                    </p>
                  </>
                );
              }

              if (detailedView) {
                return (
                  <div className="space-y-4">
                    {groupedBuckets.map(({ group, questions }) => (
                      <div key={group.id} className="min-w-0 space-y-2">
                        {renderGroupHeader(group)}
                        {questions.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-vibe-border px-3 py-2.5 text-center text-xs text-vibe-dim">
                            {t.ielts.noMatchingItemsFilter}
                          </div>
                        ) : (
                          <div className="space-y-2">{questions.map(renderQuestionCard)}</div>
                        )}
                      </div>
                    ))}
                    {ungroupedQuestions.length > 0 && (
                      <div className="space-y-2">
                        {ungroupedQuestions.map(renderQuestionCard)}
                      </div>
                    )}
                  </div>
                );
              }

              if (groupedBuckets.length === 1) {
                const [{ group, questions }] = groupedBuckets;
                return (
                  <div className="space-y-2.5">
                    {renderGroupHeader(group)}
                    <div className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {questions.map(renderQuestionCard)}
                    </div>
                    {ungroupedQuestions.length > 0 && (
                      <div className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {ungroupedQuestions.map(renderQuestionCard)}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                  <div className={`grid items-start gap-3 ${groupColsClass}`}>
                    {groupedBuckets.map(({ group, questions }) => (
                      <div key={group.id} className="min-w-0 space-y-2">
                        {renderGroupHeader(group)}
                        {questions.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-vibe-border px-2.5 py-3 text-center text-[11px] text-vibe-dim">
                            {t.ielts.noMatchingItemsFilter}
                          </div>
                        ) : (
                          <div className="space-y-2">{questions.map(renderQuestionCard)}</div>
                        )}
                      </div>
                    ))}
                  </div>
                  {ungroupedQuestions.length > 0 && (
                    <div className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {ungroupedQuestions.map(renderQuestionCard)}
                    </div>
                  )}
                </div>
              );
            })()}
          </Card>
        );
      })}

      <MistakeRetryModal
        open={retryOpen}
        onClose={() => setRetryOpen(false)}
        items={missedRetryItems}
      />
    </div>
  );
}

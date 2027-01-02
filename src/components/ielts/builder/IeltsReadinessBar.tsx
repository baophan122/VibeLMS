"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Info,
} from "lucide-react";
import type { IeltsSkillKey } from "@/lib/ielts/builder-types";
import type {
  IeltsReadinessIssue,
  IeltsReadinessReport,
} from "@/lib/ielts/builder-readiness";
import { useLocale } from "@/components/providers/LocaleProvider";

export function IeltsReadinessBar({
  report,
  skillLabels,
  onJumpToIssue,
}: {
  report: IeltsReadinessReport;
  skillLabels: Record<IeltsSkillKey, string>;
  onJumpToIssue: (issue: IeltsReadinessIssue) => void;
}) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);

  const actionableIssues = report.issues.filter((i) => i.severity !== "info");
  const infoIssues = report.issues.filter((i) => i.severity === "info");

  // Sticky bottom bar already displays "Ready to publish" when there are no issues or hints.
  if (actionableIssues.length === 0 && infoIssues.length === 0) {
    return null;
  }

  function formatIssueText(issue: IeltsReadinessIssue): string {
    const skillName = issue.skill ? skillLabels[issue.skill] : "";
    switch (issue.code) {
      case "TITLE_TOO_SHORT":
        return t.ielts.titleMinLengthError;
      case "TITLE_TOO_LONG":
        return `${t.ielts.testTitleLabel}: ${issue.count ?? 0}/${issue.total ?? 160}`;
      case "MISSING_AUDIO":
        return t.ielts.readinessMissingAudio;
      case "MISSING_PART_AUDIO":
        return t.ielts.readinessMissingPartAudio
          .replace("{missing}", String(issue.count ?? 0))
          .replace("{total}", String(issue.total ?? 0));
      case "MISSING_ANSWER_KEYS":
        return `${skillName ? `${skillName}: ` : ""}${t.ielts.readinessMissingKeys.replace(
          "{count}",
          String(issue.count ?? 0),
        )}`;
      case "INVALID_OPTIONS":
        return `${skillName ? `${skillName}: ` : ""}${t.ielts.optionsValidationError}`;
      case "EMPTY_PASSAGE":
        return t.ielts.readinessEmptyPassage.replace(
          "{part}",
          issue.partLabel ?? String((issue.groupIndex ?? 0) + 1),
        );
      case "EMPTY_PROMPTS":
        return `${skillName ? `${skillName}: ` : ""}${t.ielts.readinessEmptyPrompts.replace(
          "{count}",
          String(issue.count ?? 0),
        )}`;
      case "DUPLICATE_QUESTION_NUMBERS":
        return `${skillName ? `${skillName}: ` : ""}${t.ielts.autoNumberBtn} (${issue.count ?? 0})`;
      case "EXTRA_WRITING_TASKS":
        return t.ielts.readinessExtraWritingTasks.replace(
          "{count}",
          String(issue.count ?? 0),
        );
      case "QUESTION_COUNT_BENCHMARK":
        return t.ielts.readinessQuestionCountHint
          .replace("{skill}", skillName)
          .replace("{count}", String(issue.count ?? 0));
      case "SCHEMA_LIMIT":
        return `${skillName ? `${skillName}: ` : ""}${issue.detail ?? t.ielts.saveTestFailed}`;
    }
  }

  const toneCls =
    report.blockingCount > 0
      ? "border-rose-300/80 bg-rose-50/70 dark:border-rose-800/70 dark:bg-rose-950/30"
      : report.warningCount > 0
        ? "border-amber-300/80 bg-amber-50/70 dark:border-amber-800/70 dark:bg-amber-950/30"
        : "border-emerald-300/80 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/30";

  return (
    <div className={`rounded-2xl border px-4 py-3 ${toneCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {report.blockingCount > 0 ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          ) : report.warningCount > 0 ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <span className="text-xs font-bold text-vibe-ink">{t.ielts.readinessTitle}</span>
          <span className="text-xs text-vibe-sub font-tabular">
            {report.totalActionableCount === 0
              ? t.ielts.readinessReady
              : t.ielts.readinessIssuesCount.replace(
                  "{count}",
                  String(report.totalActionableCount),
                )}
          </span>
          {infoIssues.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {infoIssues.map((info) => (
                <span
                  key={info.id}
                  className="inline-flex items-center gap-1 rounded-full border border-vibe-border bg-vibe-surface px-2 py-0.5 font-tabular text-[11px] font-medium text-vibe-sub"
                >
                  <Info className="h-3 w-3 shrink-0 text-vibe-secondary" />
                  {formatIssueText(info)}
                </span>
              ))}
            </div>
          )}
        </div>

        {actionableIssues.length > 0 && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <span>{expanded ? t.ielts.hideDetailsBtn : t.ielts.readinessTitle}</span>
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>

      {expanded && actionableIssues.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-vibe-border/60 pt-2.5">
          {actionableIssues.map((issue) => (
            <button
              key={issue.id}
              type="button"
              onClick={() => onJumpToIssue(issue)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-left text-xs font-semibold transition sm:min-h-0 ${
                issue.severity === "error"
                  ? "border-rose-300 bg-vibe-surface text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/60"
                  : "border-amber-300 bg-vibe-surface text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-200 dark:hover:bg-amber-950/60"
              }`}
            >
              {issue.severity === "error" ? (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{formatIssueText(issue)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

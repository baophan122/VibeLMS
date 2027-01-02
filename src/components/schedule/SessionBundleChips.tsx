"use client";

import Link from "next/link";
import { Award, BookOpen, FileText, FolderOpen, Layers } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { SessionResourceItem } from "@/lib/classrooms/lesson-bundle";

export function SessionBundleChips({
  lessonSummary,
  resources = [],
}: {
  lessonSummary?: string;
  resources?: SessionResourceItem[];
}) {
  const { t } = useLocale();
  const hasSummary = Boolean(lessonSummary?.trim());
  const hasResources = resources.length > 0;

  if (!hasSummary && !hasResources) return null;

  function renderIcon(type: SessionResourceItem["resourceType"]) {
    switch (type) {
      case "MATERIAL":
        return <FolderOpen className="h-3 w-3 shrink-0" />;
      case "VOCAB_DECK":
        return <Layers className="h-3 w-3 shrink-0" />;
      case "EXERCISE":
        return <BookOpen className="h-3 w-3 shrink-0" />;
      case "IELTS_TEST":
        return <Award className="h-3 w-3 shrink-0" />;
    }
  }

  function typeLabel(type: SessionResourceItem["resourceType"]) {
    switch (type) {
      case "MATERIAL":
        return t.schedule.resourceTypeMaterial;
      case "VOCAB_DECK":
        return t.schedule.resourceTypeVocab;
      case "EXERCISE":
        return t.schedule.resourceTypeExercise;
      case "IELTS_TEST":
        return t.schedule.resourceTypeIelts;
    }
  }

  function toneClass(type: SessionResourceItem["resourceType"]) {
    switch (type) {
      case "MATERIAL":
        return "border-sky-200 bg-sky-50/80 text-sky-800 hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-950/70";
      case "VOCAB_DECK":
        return "border-purple-200 bg-purple-50/80 text-purple-800 hover:bg-purple-100 dark:border-purple-900/60 dark:bg-purple-950/40 dark:text-purple-300 dark:hover:bg-purple-950/70";
      case "EXERCISE":
        return "border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70";
      case "IELTS_TEST":
        return "border-amber-200 bg-amber-50/80 text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70";
    }
  }

  return (
    <div className="mt-2.5 space-y-2 rounded-lg border border-vibe-border bg-vibe-surface/70 p-2.5">
      {hasSummary && (
        <div className="flex items-start gap-2 text-xs text-vibe-ink">
          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-vibe-secondary" />
          <p className="min-w-0 flex-1 whitespace-pre-wrap break-words leading-relaxed">
            {lessonSummary}
          </p>
        </div>
      )}
      {hasResources && (
        <div className="flex flex-wrap items-center gap-1.5">
          {resources.map((res) => (
            <Link
              key={res.id}
              href={res.href}
              className={`inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors sm:min-h-0 ${toneClass(
                res.resourceType,
              )}`}
            >
              {renderIcon(res.resourceType)}
              <span className="shrink-0 opacity-75">{typeLabel(res.resourceType)}:</span>
              <span className="truncate">{res.title}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

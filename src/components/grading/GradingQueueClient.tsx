"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Award, ClipboardCheck, FileText, Search, ArrowUpDown, Clock, CheckCircle2 } from "lucide-react";
import { Badge, Card } from "@aws-amplify/ui-react";
import { BandBadge, EmptyState, StatCard, StatusBadge } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateTime } from "@/lib/utils";

export interface QueueItem {
  id: string;
  kind: "IELTS" | "EXERCISE";
  href: string;
  status: string;
  studentName: string;
  studentEmail: string;
  title: string;
  contextLabel: string;
  submittedAt: string | null;
  scoreLabel?: string;
  bands?: {
    l: number | null;
    r: number | null;
    w: number | null;
    s: number | null;
  };
}

export function GradingQueueClient({
  items,
  counts,
}: {
  items: QueueItem[];
  counts: { pending: number; inReview: number; graded: number; total?: number };
}) {
  const { t, locale } = useLocale();
  const [statusTab, setStatusTab] = useState<"PENDING" | "GRADED" | "ALL">("PENDING");
  const [kindFilter, setKindFilter] = useState<"ALL" | "IELTS" | "EXERCISE">("ALL");
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<"oldest" | "newest">("oldest");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((it) => {
        if (
          statusTab === "PENDING" &&
          !["SUBMITTED", "IN_REVIEW", "REVISION_REQUESTED"].includes(it.status)
        ) {
          return false;
        }
        if (statusTab === "GRADED" && it.status !== "GRADED") return false;
        if (kindFilter !== "ALL" && it.kind !== kindFilter) return false;
        if (
          q &&
          !it.studentName.toLowerCase().includes(q) &&
          !it.studentEmail.toLowerCase().includes(q) &&
          !it.title.toLowerCase().includes(q) &&
          !it.contextLabel.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ta = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
        const tb = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
        return sortOrder === "oldest" ? ta - tb : tb - ta;
      });
  }, [items, statusTab, kindFilter, search, sortOrder]);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label={t.grading.pending}
          value={counts.pending}
          icon={<Clock className="h-5 w-5" />}
          accentColor="#D97706"
        />
        <StatCard
          label={t.grading.inReview}
          value={counts.inReview}
          icon={<ClipboardCheck className="h-5 w-5" />}
          accentColor="#1D4E89"
        />
        <StatCard
          label={t.grading.graded}
          value={counts.graded}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accentColor="#059669"
        />
      </div>

      {/* Filter Toolbar */}
      <Card variation="outlined" padding="0.875rem">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "PENDING", label: `${t.grading.pending} (${counts.pending + counts.inReview})` },
                { key: "GRADED", label: `${t.grading.graded} (${counts.graded})` },
                { key: "ALL", label: `${t.common.all} (${counts.total ?? items.length})` },
              ] as const
            ).map((tabItem) => (
              <button
                key={tabItem.key}
                type="button"
                onClick={() => setStatusTab(tabItem.key)}
                className={`min-h-[40px] rounded-full px-3.5 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                  statusTab === tabItem.key
                    ? "bg-[#1D4E89] text-white"
                    : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute left-2.5 top-3 h-3.5 w-3.5 text-vibe-dim sm:top-2" />
              <input
                type="text"
                placeholder={t.grading.searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-vibe-border bg-vibe-canvas py-1.5 pl-8 pr-3 text-xs focus:border-[#1D4E89] focus:outline-none sm:min-h-0 sm:w-52"
              />
            </div>

            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as "ALL" | "IELTS" | "EXERCISE")}
              className="min-h-[40px] rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 text-xs font-semibold sm:min-h-0"
            >
              <option value="ALL">{t.materials.allTypes}</option>
              <option value="IELTS">{t.nav.ielts}</option>
              <option value="EXERCISE">{t.nav.exercises}</option>
            </select>

            <button
              type="button"
              onClick={() => setSortOrder((o) => (o === "oldest" ? "newest" : "oldest"))}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              {sortOrder === "oldest" ? t.grading.oldestFirst : t.grading.newestFirst}
            </button>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title={t.grading.emptyQueue}
          description=""
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Link key={`${item.kind}-${item.id}`} href={item.href} className="block">
              <Card
                variation="outlined"
                padding="1rem"
                className="transition hover:border-[#1D4E89] hover:shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        size="small"
                        variation={item.kind === "IELTS" ? "info" : undefined}
                        className="shrink-0 whitespace-nowrap"
                      >
                        {item.kind === "IELTS" ? (
                          <Award className="mr-1 h-3 w-3" />
                        ) : (
                          <FileText className="mr-1 h-3 w-3" />
                        )}
                        {item.contextLabel}
                      </Badge>
                      <span className="text-sm font-extrabold text-vibe-ink">
                        {item.studentName}
                      </span>
                      <span className="break-all text-xs text-vibe-dim">{item.studentEmail}</span>
                    </div>
                    <div className="mt-1 text-xs text-vibe-sub">
                      {item.title} · {t.grading.submittedPrefix} {formatDateTime(item.submittedAt, locale)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {item.bands ? (
                      <>
                        <BandBadge band={item.bands.l} label="L" />
                        <BandBadge band={item.bands.r} label="R" />
                        <BandBadge band={item.bands.w} label="W" />
                        <BandBadge band={item.bands.s} label="S" />
                      </>
                    ) : (
                      item.scoreLabel && (
                        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-bold text-[#1D4E89] dark:text-[#60A5FA]">
                          {item.scoreLabel}
                        </span>
                      )
                    )}
                    <StatusBadge status={item.status} />
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  BookOpen,
  Calendar,
  ClipboardCheck,
  FolderOpen,
  Layers,
  LayoutDashboard,
  Loader2,
  Search,
  User,
  Users,
  X,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

interface SearchHit {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  kind: "student" | "classroom" | "deck" | "exercise" | "material" | "ielts" | "shortcut";
}

export function QuickSearchButton({
  role = "TEACHER",
  hasIeltsAccess = true,
}: {
  role?: "ADMIN" | "TEACHER" | "STUDENT";
  hasIeltsAccess?: boolean;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const shortcuts = useMemo<SearchHit[]>(() => {
    const base: SearchHit[] = [
      { id: "sc-dash", title: t.nav.dashboard, subtitle: "", href: "/dashboard", kind: "shortcut" },
      { id: "sc-sched", title: t.nav.schedule, subtitle: "", href: "/schedule", kind: "shortcut" },
      { id: "sc-ex", title: t.nav.exercises, subtitle: "", href: "/exercises", kind: "shortcut" },
      { id: "sc-vocab", title: t.nav.vocab, subtitle: "", href: "/vocab", kind: "shortcut" },
      { id: "sc-mat", title: t.nav.materials, subtitle: "", href: "/materials", kind: "shortcut" },
    ];
    if (role !== "STUDENT") {
      base.splice(2, 0, {
        id: "sc-cls",
        title: t.nav.classrooms,
        subtitle: "",
        href: "/classrooms",
        kind: "shortcut",
      });
      base.splice(4, 0, {
        id: "sc-grade",
        title: t.nav.grading,
        subtitle: "",
        href: "/grading",
        kind: "shortcut",
      });
    }
    if (role !== "STUDENT" || hasIeltsAccess) {
      base.push({
        id: "sc-ielts",
        title: t.nav.ielts,
        subtitle: "",
        href: "/ielts",
        kind: "shortcut",
      });
    }
    return base;
  }, [role, hasIeltsAccess, t.nav]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery("");
      setHits([]);
      setActiveIdx(0);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || !trimmed) {
      setHits([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data) return;
          const merged: SearchHit[] = [
            ...(data.students ?? []).map((x: Omit<SearchHit, "kind">) => ({ ...x, kind: "student" as const })),
            ...(data.classrooms ?? []).map((x: Omit<SearchHit, "kind">) => ({ ...x, kind: "classroom" as const })),
            ...(data.decks ?? []).map((x: Omit<SearchHit, "kind">) => ({ ...x, kind: "deck" as const })),
            ...(data.exercises ?? []).map((x: Omit<SearchHit, "kind">) => ({ ...x, kind: "exercise" as const })),
            ...(data.materials ?? []).map((x: Omit<SearchHit, "kind">) => ({ ...x, kind: "material" as const })),
            ...(data.ieltsTests ?? []).map((x: Omit<SearchHit, "kind">) => ({ ...x, kind: "ielts" as const })),
          ];
          setHits(merged);
          setActiveIdx(0);
        })
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const kindLabel = useMemo(
    () => ({
      student: t.vocab.colStudent,
      classroom: t.vocab.classroom,
      deck: t.nav.vocab,
      exercise: t.nav.exercises,
      material: t.nav.materials,
      ielts: t.nav.ielts,
      shortcut: t.nav.quickJumpBadge,
    }),
    [t.nav, t.vocab.classroom, t.vocab.colStudent],
  );

  const displayedHits = query.trim() ? hits : shortcuts;

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(Math.max(0, displayedHits.length - 1), i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && displayedHits[activeIdx]) {
      e.preventDefault();
      go(displayedHits[activeIdx].href);
    }
  }

  function getIcon(item: SearchHit) {
    if (item.kind === "student") return User;
    if (item.kind === "classroom") return Users;
    if (item.kind === "deck") return Layers;
    if (item.kind === "material") return FolderOpen;
    if (item.kind === "ielts") return Award;
    if (item.kind === "shortcut") {
      if (item.href === "/dashboard") return LayoutDashboard;
      if (item.href === "/schedule") return Calendar;
      if (item.href === "/grading") return ClipboardCheck;
      if (item.href === "/classrooms") return Users;
      if (item.href === "/vocab") return Layers;
      if (item.href === "/materials") return FolderOpen;
      if (item.href === "/ielts") return Award;
    }
    return BookOpen;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t.nav.quickSearch}
        className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 sm:h-9 sm:px-3"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="hidden md:inline">{t.nav.quickSearch}</span>
        <kbd className="hidden rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 md:inline">
          Ctrl K
        </kbd>
      </button>

      {open && (
        <div
          className="vibe-modal-backdrop !items-start pt-16 sm:pt-24"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="vibe-card w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="flex items-center gap-2.5 border-b border-vibe-border px-4 py-3">
              {loading ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-vibe-dim" />
              ) : (
                <Search className="h-4 w-4 shrink-0 text-vibe-dim" />
              )}
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  role === "STUDENT"
                    ? t.nav.quickSearchPlaceholderStudent
                    : t.nav.quickSearchPlaceholder
                }
                className="w-full bg-transparent text-sm text-vibe-ink placeholder:text-vibe-dim focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t.common.close}
                className="rounded-lg p-1 text-vibe-dim hover:bg-vibe-muted hover:text-vibe-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2">
              {query.trim() && !loading && hits.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-vibe-dim">
                  {t.nav.quickSearchEmpty}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {!query.trim() && (
                    <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                      {t.nav.quickJumpHeading}
                    </div>
                  )}
                  {displayedHits.map((item, idx) => {
                    const Icon = getIcon(item);
                    const active = idx === activeIdx;
                    return (
                      <button
                        key={`${item.kind}-${item.id}`}
                        type="button"
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => go(item.href)}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition ${
                          active ? "vibe-nav-active" : "hover:bg-vibe-muted/60"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0 opacity-80" />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-vibe-ink">
                              {item.title}
                            </div>
                            {item.subtitle && (
                              <div className="truncate text-[11px] text-vibe-sub">
                                {item.subtitle}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-md border border-vibe-border bg-vibe-canvas px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                          {kindLabel[item.kind]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
import {
  isTopOverlayLayer,
  popOverlayLayer,
  pushOverlayLayer,
} from "@/components/ui";
import { resolveNavLabel } from "@/lib/i18n/nav-labels";

export interface QuickSearchSiteSettings {
  enableVocabSection?: boolean;
  navDashboardLabel?: string;
  navScheduleLabel?: string;
  navClassroomsLabel?: string;
  navExercisesLabel?: string;
  navGradingLabel?: string;
  navIeltsLabel?: string;
  navVocabLabel?: string;
  navMaterialsLabel?: string;
}

interface SearchHit {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  kind: "student" | "classroom" | "deck" | "exercise" | "material" | "ielts" | "shortcut";
}

const SEARCH_FOCUSABLE_SELECTOR =
  'a[href], area[href], button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function QuickSearchButton({
  role = "TEACHER",
  hasIeltsAccess = true,
  siteSettings,
}: {
  role?: "ADMIN" | "TEACHER" | "STUDENT";
  hasIeltsAccess?: boolean;
  siteSettings?: QuickSearchSiteSettings;
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropPointerDownRef = useRef(false);
  const overlayLayerId = useId();
  const listboxId = useId();
  const quickJumpHeadingId = useId();

  const showVocab = role === "ADMIN" || (siteSettings?.enableVocabSection ?? true);

  const labels = useMemo(
    () => ({
      dashboard: siteSettings?.navDashboardLabel
        ? resolveNavLabel(siteSettings.navDashboardLabel, "dashboard", locale)
        : t.nav.dashboard,
      schedule: siteSettings?.navScheduleLabel
        ? resolveNavLabel(siteSettings.navScheduleLabel, "schedule", locale)
        : t.nav.schedule,
      classrooms: siteSettings?.navClassroomsLabel
        ? resolveNavLabel(siteSettings.navClassroomsLabel, "classrooms", locale)
        : t.nav.classrooms,
      exercises: siteSettings?.navExercisesLabel
        ? resolveNavLabel(siteSettings.navExercisesLabel, "exercises", locale)
        : t.nav.exercises,
      grading: siteSettings?.navGradingLabel
        ? resolveNavLabel(siteSettings.navGradingLabel, "grading", locale)
        : t.nav.grading,
      ielts: siteSettings?.navIeltsLabel
        ? resolveNavLabel(siteSettings.navIeltsLabel, "ielts", locale)
        : t.nav.ielts,
      vocab: siteSettings?.navVocabLabel
        ? resolveNavLabel(siteSettings.navVocabLabel, "vocab", locale)
        : t.nav.vocab,
      materials: siteSettings?.navMaterialsLabel
        ? resolveNavLabel(siteSettings.navMaterialsLabel, "materials", locale)
        : t.nav.materials,
    }),
    [siteSettings, locale, t.nav],
  );

  const shortcuts = useMemo<SearchHit[]>(() => {
    const base: SearchHit[] = [
      { id: "sc-dash", title: labels.dashboard, subtitle: "", href: "/dashboard", kind: "shortcut" },
      { id: "sc-sched", title: labels.schedule, subtitle: "", href: "/schedule", kind: "shortcut" },
      { id: "sc-ex", title: labels.exercises, subtitle: "", href: "/exercises", kind: "shortcut" },
      ...(showVocab
        ? [{ id: "sc-vocab", title: labels.vocab, subtitle: "", href: "/vocab", kind: "shortcut" as const }]
        : []),
      { id: "sc-mat", title: labels.materials, subtitle: "", href: "/materials", kind: "shortcut" },
    ];
    if (role !== "STUDENT") {
      base.splice(2, 0, {
        id: "sc-cls",
        title: labels.classrooms,
        subtitle: "",
        href: "/classrooms",
        kind: "shortcut",
      });
      base.splice(4, 0, {
        id: "sc-grade",
        title: labels.grading,
        subtitle: "",
        href: "/grading",
        kind: "shortcut",
      });
    }
    if (role !== "STUDENT" || hasIeltsAccess) {
      base.push({
        id: "sc-ielts",
        title: labels.ielts,
        subtitle: "",
        href: "/ielts",
        kind: "shortcut",
      });
    }
    return base;
  }, [role, hasIeltsAccess, showVocab, labels]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    backdropPointerDownRef.current = false;
    if (!open) {
      setQuery("");
      setHits([]);
      setSearchError(null);
      setActiveIdx(0);
      return;
    }
    pushOverlayLayer(overlayLayerId);
    const previousActive = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      if (isTopOverlayLayer(overlayLayerId)) {
        inputRef.current?.focus();
      }
    }, 20);

    const onDialogKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(overlayLayerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOpen(false);
        return;
      }
      if (e.key === "Tab") {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(SEARCH_FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (active === first || !active || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !active || !container.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onDialogKey);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onDialogKey);
      popOverlayLayer(overlayLayerId);
      if (
        previousActive &&
        previousActive.isConnected &&
        typeof previousActive.focus === "function"
      ) {
        previousActive.focus();
      }
    };
  }, [open, overlayLayerId]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || !trimmed) {
      setHits([]);
      setSearchError(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const delayMs = trimmed.length < 2 ? 250 : 180;
    setLoading(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error("search failed");
          return res.json();
        })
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
        .catch((err: unknown) => {
          if ((err as { name?: string })?.name === "AbortError") return;
          setHits([]);
          setSearchError(t.nav.quickSearchError);
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, t.nav.quickSearchError]);

  const kindLabel = useMemo(
    () => ({
      student: t.vocab.colStudent,
      classroom: t.vocab.classroom,
      deck: labels.vocab,
      exercise: labels.exercises,
      material: labels.materials,
      ielts: labels.ielts,
      shortcut: t.nav.quickJumpBadge,
    }),
    [labels, t.nav.quickJumpBadge, t.vocab.classroom, t.vocab.colStudent],
  );

  const displayedHits = query.trim() ? hits : shortcuts;

  useEffect(() => {
    if (!open) return;
    const activeEl = document.getElementById(`${listboxId}-opt-${activeIdx}`);
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeIdx, listboxId]);

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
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
        title={t.nav.quickSearch}
        className="vibe-btn-secondary vibe-btn-sm vibe-search-trigger"
      >
        <Search className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden md:inline">{t.nav.quickSearch}</span>
        <kbd className="hidden rounded border border-vibe-border bg-vibe-canvas px-1.5 py-0.5 font-mono text-[10px] text-vibe-dim md:inline">
          Ctrl K
        </kbd>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="vibe-modal-backdrop !items-start pt-16 sm:pt-24"
            role="dialog"
            aria-modal="true"
            aria-label={t.nav.quickSearch}
            onPointerDown={(e) => {
              backdropPointerDownRef.current = e.target === e.currentTarget;
            }}
            onClick={(e) => {
              const startedOnBackdrop = backdropPointerDownRef.current;
              backdropPointerDownRef.current = false;
              if (startedOnBackdrop && e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              ref={dialogRef}
              tabIndex={-1}
              className="vibe-card w-full max-w-lg overflow-hidden shadow-2xl focus:outline-none"
            >
              <div className="flex items-center gap-2.5 border-b border-vibe-border px-4 py-3 transition-colors focus-within:border-vibe-brand focus-within:shadow-[inset_0_-2px_0_0_var(--vibe-focus-ring)]">
                {loading ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-vibe-dim" />
                ) : (
                  <Search className="h-4 w-4 shrink-0 text-vibe-dim" />
                )}
                <input
                  ref={inputRef}
                  type="text"
                  enterKeyHint="search"
                  role="combobox"
                  aria-expanded={open}
                  aria-controls={listboxId}
                  aria-activedescendant={
                    displayedHits[activeIdx] ? `${listboxId}-opt-${activeIdx}` : undefined
                  }
                  aria-label={
                    role === "STUDENT"
                      ? t.nav.quickSearchPlaceholderStudent
                      : t.nav.quickSearchPlaceholder
                  }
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
                  title={t.common.close}
                  className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="max-h-[60vh] overflow-y-auto p-2">
                {searchError ? (
                  <div
                    role="alert"
                    className="px-3 py-5 text-center text-xs font-semibold text-red-600 dark:text-red-400"
                  >
                    {searchError}
                  </div>
                ) : query.trim() && !loading && hits.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-vibe-dim" role="status" aria-live="polite">
                    {t.nav.quickSearchEmpty}
                  </div>
                ) : (
                  <>
                    {!query.trim() && (
                      <div
                        id={quickJumpHeadingId}
                        className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-vibe-dim"
                      >
                        {t.nav.quickJumpHeading}
                      </div>
                    )}
                    <div
                      id={listboxId}
                      role="listbox"
                      aria-labelledby={!query.trim() ? quickJumpHeadingId : undefined}
                      aria-label={query.trim() ? t.nav.quickSearch : undefined}
                      className="space-y-0.5"
                    >
                      {displayedHits.map((item, idx) => {
                        const Icon = getIcon(item);
                        const active = idx === activeIdx;
                        return (
                          <button
                            key={`${item.kind}-${item.id}`}
                            id={`${listboxId}-opt-${idx}`}
                            type="button"
                            tabIndex={-1}
                            role="option"
                            aria-selected={active}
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
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

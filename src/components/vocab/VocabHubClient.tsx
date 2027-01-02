"use client";

import { useDeferredValue, useEffect, useMemo, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Card,
  Flex,
  Heading,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import { Plus, Layers, Sparkles, Flame, CheckCircle2, Clock, Search, ArrowRight, Upload, Trash2 } from "lucide-react";
import { ConfirmDialog, EmptyState, ModalDialog, PageHeader, StatCard } from "@/components/ui";
import { AudienceSelector, formatAudienceBadgeLabel } from "@/components/ui/AudienceSelector";
import { normalizeAudienceScope } from "@/lib/auth/audience-types";
import type { DeckVisibility } from "@/lib/vocab/deck-access";
import { VocabActivityCard } from "@/components/vocab/VocabActivityCard";

const FlashcardImportModal = dynamic(
  () => import("@/components/vocab/FlashcardImportModal").then((m) => m.FlashcardImportModal),
  { ssr: false },
);
import { WeeklyGoalCard } from "@/components/vocab/WeeklyGoalCard";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { DEFAULT_GENERAL_LABELS } from "@/lib/i18n/auto-content";
import type { StreakStats } from "@/lib/vocab/streak";

export interface VocabDeckSummary {
  id: string;
  title: string;
  description: string;
  levelLabel: string;
  topicTag: string;
  visibility: string;
  classroomTitle: string | null;
  classroomIsIelts?: boolean;
  targetStudentName?: string | null;
  authorName: string;
  totalCards: number;
  dueCount: number;
  masteredCount: number;
  canDelete?: boolean;
}

export function VocabHubClient({
  role,
  pageTitle,
  defaultNewCardsPerDay = 15,
  classrooms,
  directStudents = [],
  weeklyGoal,
  decks,
  recentReviews7d,
  streakStats,
}: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  pageTitle?: string;
  defaultNewCardsPerDay?: number;
  classrooms: Array<{ id: string; title: string; isIeltsClass?: boolean }>;
  directStudents?: Array<{ id: string; name: string; email: string }>;
  weeklyGoal?: {
    reviewGoal: number;
    daysGoal: number;
    reviews7d: number;
    activeDays7d: number;
  };
  decks: VocabDeckSummary[];
  recentReviews7d: number;
  streakStats?: StreakStats;
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [deckList, setDeckList] = useState(decks);
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VocabDeckSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setDeckList(decks);
  }, [decks]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [levelLabel, setLevelLabel] = useState(() => DEFAULT_GENERAL_LABELS[locale]);
  const [topicTag, setTopicTag] = useState(() => DEFAULT_GENERAL_LABELS[locale]);
  const [newCardsPerDay, setNewCardsPerDay] = useState(() => String(defaultNewCardsPerDay));
  const [visibility, setVisibility] = useState<DeckVisibility>(
    role === "STUDENT" ? "PRIVATE" : classrooms.length > 0 ? "CLASSROOM" : "PUBLIC_TEMPLATE",
  );
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id ?? "");
  const [targetStudentId, setTargetStudentId] = useState(directStudents[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const topics = useMemo(
    () => ["ALL", ...new Set(deckList.map((d) => d.topicTag).filter(Boolean))],
    [deckList],
  );

  const deferredSearch = useDeferredValue(search);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return deckList.filter((d) => {
      if (topic !== "ALL" && d.topicTag !== topic) return false;
      if (
        q &&
        !d.title.toLowerCase().includes(q) &&
        !d.description.toLowerCase().includes(q) &&
        !d.topicTag.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [deckList, deferredSearch, topic]);

  const totalCards = deckList.reduce((s, d) => s + d.totalCards, 0);
  const totalDue = deckList.reduce((s, d) => s + d.dueCount, 0);
  const totalMastered = deckList.reduce((s, d) => s + d.masteredCount, 0);

  async function handleConfirmDeleteDeck() {
    if (deleting || !deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/vocab/decks/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setDeleteError(data.error ?? t.vocab.deckDeleteError);
        setDeleteTarget(null);
        return;
      }
      setDeckList((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setDeleteError(t.vocab.deckDeleteError);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const parsedPace = Number.parseInt(newCardsPerDay, 10);
      const res = await fetch("/api/vocab/decks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          levelLabel,
          topicTag,
          newCardsPerDay:
            Number.isFinite(parsedPace) && parsedPace >= 1
              ? Math.min(200, parsedPace)
              : defaultNewCardsPerDay,
          visibility: role === "STUDENT" ? "PRIVATE" : visibility,
          classroomId: visibility === "CLASSROOM" && classroomId ? classroomId : null,
          targetStudentId: visibility === "DIRECT_STUDENT" && targetStudentId ? targetStudentId : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.deck?.id) {
        setError(data?.error ?? t.vocab.createDeckError);
        return;
      }
      setCreateOpen(false);
      router.push(`/vocab/${data.deck.id}`);
      router.refresh();
    } catch {
      setError(t.vocab.createDeckError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.vocab.eyebrow}
        title={pageTitle ?? t.vocab.title}
        subtitle={t.vocab.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {totalDue > 0 && (
              <Link href="/vocab/review" className="vibe-btn-primary">
                <Sparkles className="h-4 w-4" /> {t.vocab.reviewAllDue} ({totalDue})
              </Link>
            )}
            <button type="button" onClick={() => setImportOpen(true)} className="vibe-btn-secondary">
              <Upload className="h-4 w-4" /> {t.vocab.importDeck}
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className={totalDue > 0 ? "vibe-btn-secondary" : "vibe-btn-primary"}
            >
              <Plus className="h-4 w-4" /> {t.vocab.createDeck}
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label={t.vocab.dueForReview}
          value={totalDue}
          hint={t.vocab.scheduledByFsrs}
          icon={<Clock className="h-5 w-5" />}
          accentColor="#D97706"
        />
        <StatCard
          label={t.vocab.totalCards}
          value={totalCards}
          hint={`${deckList.length} ${pickCountUnit(deckList.length, t.vocab.deckSingular, t.vocab.decksUnit, locale)}`}
          icon={<Layers className="h-5 w-5" />}
          accentColor="var(--vibe-primary, #1D4E89)"
        />
        <StatCard
          label={t.vocab.mastered}
          value={totalMastered}
          hint={t.vocab.masteredHint}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accentColor="#059669"
        />
        <StatCard
          label={t.vocab.reviews7d}
          value={recentReviews7d}
          hint={
            streakStats
              ? `${streakStats.currentStreak}${t.vocab.daysShort} · ${t.vocab.bestStreak} ${streakStats.longestStreak}${t.vocab.daysShort}`
              : t.vocab.scheduledByFsrs
          }
          icon={<Flame className="h-5 w-5" />}
          accentColor="var(--vibe-accent, #7C3AED)"
        />
      </div>

      {deleteError && (
        <Alert variation="error" isDismissible onDismiss={() => setDeleteError(null)}>
          {deleteError}
        </Alert>
      )}

      {weeklyGoal && role === "STUDENT" && (
        <WeeklyGoalCard
          reviewGoal={weeklyGoal.reviewGoal}
          daysGoal={weeklyGoal.daysGoal}
          reviews7d={weeklyGoal.reviews7d}
          activeDays7d={weeklyGoal.activeDays7d}
        />
      )}

      {streakStats && <VocabActivityCard streakStats={streakStats} />}

      <Card variation="outlined" padding="0.875rem">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {topics.map((tp) => (
              <button
                key={tp}
                type="button"
                aria-pressed={topic === tp}
                onClick={() => setTopic(tp)}
                className={topic === tp ? "vibe-pill vibe-pill-active" : "vibe-pill"}
              >
                {tp === "ALL" ? t.common.all : tp}
              </button>
            ))}
          </div>
          <div className="relative min-w-0 w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vibe-dim" />
            <input
              type="text"
              enterKeyHint="search"
              aria-label={t.vocab.searchDecks}
              placeholder={t.vocab.searchDecks}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="vibe-input vibe-input-sm pl-9"
            />
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title={t.vocab.noDecksFound}
          description={t.vocab.noDecksDesc}
          action={
            <Button variation="primary" onClick={() => setCreateOpen(true)}>
              {t.vocab.createDeck}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((deck) => {
            const pct =
              deck.totalCards > 0 ? Math.round((deck.masteredCount / deck.totalCards) * 100) : 0;
            return (
              <Card
                key={deck.id}
                variation="outlined"
                padding="1.25rem"
                style={{ contentVisibility: "auto", containIntrinsicSize: "auto 200px" }}
                className="vibe-cv-item flex flex-col justify-between transition hover:border-[var(--vibe-primary,#1D4E89)] hover:shadow-md"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                        {deck.topicTag}
                      </Badge>
                      {deck.visibility === "PRIVATE" && (
                        <Badge size="small" className="shrink-0 whitespace-nowrap">
                          {t.vocab.privateDeck}
                        </Badge>
                      )}
                      {deck.visibility === "IELTS_STUDENTS" && (
                        <Badge size="small" variation="success" className="shrink-0 whitespace-nowrap">
                          {t.audience.ieltsStudents}
                        </Badge>
                      )}
                      {(deck.visibility === "COMMUNICATION_STUDENTS" ||
                        deck.visibility === "GENERAL_STUDENTS") && (
                        <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                          {t.audience.communicationStudents}
                        </Badge>
                      )}
                      {deck.visibility === "DIRECT_STUDENT" && (
                        <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                          {formatAudienceBadgeLabel(
                            deck.visibility,
                            deck.classroomTitle,
                            deck.targetStudentName,
                            t,
                          )}
                        </Badge>
                      )}
                      {deck.visibility === "PUBLIC_TEMPLATE" && (
                        <Badge size="small" variation="success" className="shrink-0 whitespace-nowrap">
                          {t.audience.allStudents}
                        </Badge>
                      )}
                      {deck.visibility === "CLASSROOM" && deck.classroomIsIelts && (
                        <Badge size="small" variation="success" className="shrink-0 whitespace-nowrap">
                          IELTS
                        </Badge>
                      )}
                    </div>
                    {deck.dueCount > 0 && (
                      <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
                        {deck.dueCount} {t.vocab.dueShort}
                      </Badge>
                    )}
                  </div>
                  <Heading level={5} className="mt-3 font-extrabold">
                    {deck.title}
                  </Heading>
                  <p className="mt-1 line-clamp-2 text-xs text-vibe-sub">
                    {deck.description || t.vocab.defaultDeckDesc}
                  </p>
                  <div className="mt-4">
                    <div className="mb-1 flex justify-between text-[11px] font-semibold text-vibe-sub">
                      <span>
                        {deck.totalCards}{" "}
                        {pickCountUnit(deck.totalCards, t.vocab.cardSingular, t.vocab.cardsUnit, locale)}{" "}
                        · {deck.levelLabel}
                      </span>
                      <span className="font-tabular">{pct}% {t.vocab.masteredPct}</span>
                    </div>
                    <div
                      className="h-1.5 overflow-hidden rounded-full bg-vibe-muted"
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${deck.title} — ${t.vocab.mastered}`}
                    >
                      <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3">
                  <span className="min-w-0 truncate text-[11px] text-vibe-dim">
                    {deck.classroomTitle ?? deck.authorName}
                  </span>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {deck.canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(deck)}
                        className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                        aria-label={`${t.vocab.deleteDeck} ${deck.title}`}
                        title={t.vocab.deleteDeck}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <Link
                      href={`/vocab/${deck.id}`}
                      className="vibe-btn-ghost vibe-btn-sm"
                    >
                      {t.vocab.manage}
                    </Link>
                    <Link
                      href={`/vocab/${deck.id}/study`}
                      className="vibe-btn-primary vibe-btn-sm"
                    >
                      {t.vocab.study} <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t.vocab.createDeckModalTitle}
        subtitle={t.vocab.createDeckModalSub}
      >
        <form onSubmit={handleCreate}>
          <Flex direction="column" gap="1rem">
            {error && <Alert variation="error">{error}</Alert>}
            <TextField
              label={t.vocab.deckTitle}
              required
              placeholder={t.vocab.newDeckTitlePh}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
              <div className="min-w-0">
                <TextField label={t.vocab.topicTag} value={topicTag} onChange={(e) => setTopicTag(e.target.value)} />
              </div>
              <div className="min-w-0">
                <TextField label={t.vocab.level} value={levelLabel} onChange={(e) => setLevelLabel(e.target.value)} />
              </div>
              <div className="min-w-0">
                <TextField
                  label={t.vocab.dailyNewCards}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={200}
                  value={newCardsPerDay}
                  onChange={(e) => setNewCardsPerDay(e.target.value)}
                />
              </div>
            </div>
            <TextAreaField
              label={t.vocab.description}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {role !== "STUDENT" && (
              <AudienceSelector
                scope={normalizeAudienceScope(visibility)}
                classroomId={classroomId}
                studentId={targetStudentId}
                classrooms={classrooms}
                students={directStudents}
                onScopeChange={(next) =>
                  setVisibility((next === "ALL" ? "PUBLIC_TEMPLATE" : next) as DeckVisibility)
                }
                onClassroomChange={setClassroomId}
                onStudentChange={setTargetStudentId}
              />
            )}
            <div className="mt-1 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" onClick={() => setCreateOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                {t.vocab.createDeck}
              </Button>
            </div>
          </Flex>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteDeck}
        title={t.vocab.deleteDeckConfirmTitle}
        subtitle={deleteTarget?.title ?? ""}
        body={t.vocab.deleteDeckConfirmBody}
        confirmLabel={t.vocab.deleteDeck}
        destructive
        busy={deleting}
      />

      {importOpen && (
        <FlashcardImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          mode="new-deck"
          role={role}
          defaultNewCardsPerDay={defaultNewCardsPerDay}
          classrooms={classrooms}
          directStudents={directStudents}
          onSuccess={(res) => {
            setImportOpen(false);
            if (res.deckId) router.push(`/vocab/${res.deckId}`);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

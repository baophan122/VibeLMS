"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Card,
  Flex,
  Heading,
  SelectField,
  Text,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import { Plus, Layers, Sparkles, Flame, CheckCircle2, Clock, Search, ArrowRight, Upload } from "lucide-react";
import { EmptyState, ModalDialog, PageHeader, StatCard } from "@/components/ui";
import { FlashcardImportModal } from "@/components/vocab/FlashcardImportModal";
import { useLocale } from "@/components/providers/LocaleProvider";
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
  authorName: string;
  totalCards: number;
  dueCount: number;
  masteredCount: number;
}

export function VocabHubClient({
  role,
  classrooms,
  decks,
  recentReviews7d,
  streakStats,
}: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  classrooms: Array<{ id: string; title: string; isIeltsClass?: boolean }>;
  decks: VocabDeckSummary[];
  recentReviews7d: number;
  streakStats?: StreakStats;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [levelLabel, setLevelLabel] = useState("Band 7.0+");
  const [topicTag, setTopicTag] = useState("Academic");
  const [visibility, setVisibility] = useState<"PRIVATE" | "CLASSROOM" | "PUBLIC_TEMPLATE">(
    role === "STUDENT" ? "PRIVATE" : classrooms.length > 0 ? "CLASSROOM" : "PRIVATE",
  );
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const topics = useMemo(
    () => ["ALL", ...new Set(decks.map((d) => d.topicTag).filter(Boolean))],
    [decks],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return decks.filter((d) => {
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
  }, [decks, search, topic]);

  const totalCards = decks.reduce((s, d) => s + d.totalCards, 0);
  const totalDue = decks.reduce((s, d) => s + d.dueCount, 0);
  const totalMastered = decks.reduce((s, d) => s + d.masteredCount, 0);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/vocab/decks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          levelLabel,
          topicTag,
          visibility: role === "STUDENT" ? "PRIVATE" : visibility,
          classroomId: visibility === "CLASSROOM" && classroomId ? classroomId : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to create deck");
        return;
      }
      setCreateOpen(false);
      router.push(`/vocab/${data.deck.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.vocab.eyebrow}
        title={t.vocab.title}
        subtitle={t.vocab.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {totalDue > 0 && (
              <Link
                href="/vocab/review"
                className="vibe-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-xs sm:min-h-0"
              >
                <Sparkles className="h-3.5 w-3.5" /> {t.vocab.reviewAllDue} ({totalDue})
              </Link>
            )}
            <Button onClick={() => setImportOpen(true)}>
              <Upload className="mr-1.5 h-4 w-4" /> {t.vocab.importDeck}
            </Button>
            <Button variation={totalDue > 0 ? undefined : "primary"} onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> {t.vocab.createDeck}
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          hint={`${decks.length} ${t.vocab.decksUnit}`}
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

      {streakStats && (
        <Card variation="outlined" padding="1rem">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-vibe-sub">
                {t.vocab.heatmapTitle}
              </div>
              <div className="mt-0.5 text-xs text-vibe-dim">
                {streakStats.totalReviews} {t.vocab.totalReviewsLabel} ·{" "}
                <strong className="text-vibe-ink">{streakStats.currentStreak}</strong> {t.vocab.currentStreak} ·{" "}
                {t.vocab.bestStreak} <strong className="text-vibe-ink">{streakStats.longestStreak}{t.vocab.daysShort}</strong>
              </div>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-semibold text-vibe-dim">
              <span>{t.vocab.less}</span>
              <span className="h-3 w-3 rounded-xs bg-vibe-muted" />
              <span className="h-3 w-3 rounded-xs bg-emerald-200 dark:bg-emerald-900" />
              <span className="h-3 w-3 rounded-xs bg-emerald-400 dark:bg-emerald-700" />
              <span className="h-3 w-3 rounded-xs bg-emerald-600 dark:bg-emerald-500" />
              <span className="h-3 w-3 rounded-xs bg-emerald-800 dark:bg-emerald-300" />
              <span>{t.vocab.more}</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <div className="grid grid-flow-col grid-rows-7 gap-1 w-max">
              {streakStats.heatmap.map((day) => {
                const bg =
                  day.level === 0
                    ? "bg-vibe-muted"
                    : day.level === 1
                      ? "bg-emerald-200 dark:bg-emerald-900"
                      : day.level === 2
                        ? "bg-emerald-400 dark:bg-emerald-700"
                        : day.level === 3
                          ? "bg-emerald-600 dark:bg-emerald-500"
                          : "bg-emerald-800 dark:bg-emerald-300";
                return (
                  <span
                    key={day.dateKey}
                    aria-label={`${day.dateKey}: ${day.count} ${t.vocab.reviewUnit}`}
                    title={`${day.dateKey}: ${day.count} ${t.vocab.reviewUnit}`}
                    className={`h-3 w-3 rounded-[2px] ${bg}`}
                  />
                );
              })}
            </div>
          </div>
        </Card>
      )}

      <Card variation="outlined" padding="0.875rem">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {topics.map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setTopic(tp)}
                className={`min-h-[36px] rounded-full px-3 py-1 text-xs font-bold transition sm:min-h-0 ${
                  topic === tp
                    ? "vibe-brand-bg"
                    : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                {tp === "ALL" ? t.common.all : tp}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute left-2.5 top-3 h-3.5 w-3.5 text-vibe-dim sm:top-2" />
            <input
              type="text"
              placeholder={t.vocab.searchDecks}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[38px] w-full rounded-lg border border-vibe-border bg-vibe-canvas py-1.5 pl-8 pr-3 text-xs focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0 sm:w-52"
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
                className="flex flex-col justify-between transition hover:border-[#1D4E89] hover:shadow-md"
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
                      {deck.visibility === "PUBLIC_TEMPLATE" && (
                        <Badge size="small" variation="success" className="shrink-0 whitespace-nowrap">
                          {t.vocab.publicTemplate}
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
                        {deck.totalCards} {t.vocab.cardsUnit} · {deck.levelLabel}
                      </span>
                      <span className="font-mono">{pct}% {t.vocab.masteredPct}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-vibe-muted">
                      <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3">
                  <span className="min-w-0 truncate text-[11px] text-vibe-dim">
                    {deck.classroomTitle ?? deck.authorName}
                  </span>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <Link
                      href={`/vocab/${deck.id}`}
                      className="inline-flex min-h-[36px] items-center whitespace-nowrap px-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0 sm:px-0"
                    >
                      {t.vocab.manage}
                    </Link>
                    <Link
                      href={`/vocab/${deck.id}/study`}
                      className="vibe-btn-primary inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap px-3 py-1.5 text-xs sm:min-h-0"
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
              placeholder="Academic Word List — Set 1"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <TextField label={t.vocab.topicTag} value={topicTag} onChange={(e) => setTopicTag(e.target.value)} />
              </div>
              <div className="min-w-0">
                <TextField label={t.vocab.level} value={levelLabel} onChange={(e) => setLevelLabel(e.target.value)} />
              </div>
            </div>
            <TextAreaField
              label={t.vocab.description}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {role !== "STUDENT" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className={visibility === "CLASSROOM" ? "min-w-0" : "min-w-0 sm:col-span-2"}>
                  <SelectField
                    label={t.vocab.visibility}
                    value={visibility}
                    onChange={(e) =>
                      setVisibility(
                        e.target.value as "PRIVATE" | "CLASSROOM" | "PUBLIC_TEMPLATE",
                      )
                    }
                  >
                    {classrooms.length > 0 && (
                      <option value="CLASSROOM">{t.vocab.shareWithClassroom}</option>
                    )}
                    <option value="PUBLIC_TEMPLATE">{t.vocab.publicTemplate}</option>
                    <option value="PRIVATE">{t.vocab.privateDeck}</option>
                  </SelectField>
                </div>
                {visibility === "CLASSROOM" && classrooms.length > 0 && (
                  <div className="min-w-0">
                    <SelectField
                      label={t.vocab.classroom}
                      value={classroomId}
                      onChange={(e) => setClassroomId(e.target.value)}
                    >
                      {classrooms.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.isIeltsClass ? `${c.title} (IELTS)` : c.title}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                )}
              </div>
            )}
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button onClick={() => setCreateOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                {t.vocab.createDeck}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      <FlashcardImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        mode="new-deck"
        role={role}
        classrooms={classrooms}
        onSuccess={(res) => {
          setImportOpen(false);
          if (res.deckId) router.push(`/vocab/${res.deckId}`);
          router.refresh();
        }}
      />
    </div>
  );
}

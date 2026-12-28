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
import type { StreakStats } from "@/lib/vocab/streak";

export interface VocabDeckSummary {
  id: string;
  title: string;
  description: string;
  levelLabel: string;
  topicTag: string;
  visibility: string;
  classroomTitle: string | null;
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
  classrooms: Array<{ id: string; title: string }>;
  decks: VocabDeckSummary[];
  recentReviews7d: number;
  streakStats?: StreakStats;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [levelLabel, setLevelLabel] = useState("Band 7.0+");
  const [topicTag, setTopicTag] = useState("Academic");
  const [visibility, setVisibility] = useState<"PRIVATE" | "CLASSROOM">(
    role === "STUDENT" ? "PRIVATE" : "CLASSROOM",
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
        eyebrow="FSRS-7 Spaced Repetition · PiperTTS"
        title="Vocabulary Studio"
        subtitle="Master IELTS collocations and academic terms with Flashcards, Adaptive Learn, Match Game, and Listening Dictation."
        actions={
          <div className="flex items-center gap-2.5">
            <Button onClick={() => setImportOpen(true)}>
              <Upload className="mr-1.5 h-4 w-4" /> Import Deck
            </Button>
            <Button variation="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Create Deck
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Due for Review"
          value={totalDue}
          hint="Scheduled by FSRS-7"
          icon={<Clock className="h-5 w-5" />}
          accentColor="#D97706"
        />
        <StatCard
          label="Total Cards"
          value={totalCards}
          hint={`Across ${decks.length} deck${decks.length === 1 ? "" : "s"}`}
          icon={<Layers className="h-5 w-5" />}
          accentColor="var(--vibe-primary, #1D4E89)"
        />
        <StatCard
          label="Mastered"
          value={totalMastered}
          hint="Interval ≥ 21 days"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accentColor="#059669"
        />
        <StatCard
          label="7-Day Reviews"
          value={recentReviews7d}
          hint={
            streakStats
              ? `${streakStats.currentStreak}d streak · best ${streakStats.longestStreak}d`
              : "Keep your streak alive"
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
                12-Week Study Heatmap
              </div>
              <div className="mt-0.5 text-xs text-vibe-dim">
                {streakStats.totalReviews} total FSRS-7 review{streakStats.totalReviews === 1 ? "" : "s"} ·{" "}
                <strong className="text-vibe-ink">{streakStats.currentStreak}-day</strong> current streak ·{" "}
                best <strong className="text-vibe-ink">{streakStats.longestStreak}d</strong>
              </div>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-semibold text-vibe-dim">
              <span>Less</span>
              <span className="h-3 w-3 rounded-xs bg-vibe-muted" />
              <span className="h-3 w-3 rounded-xs bg-emerald-200 dark:bg-emerald-900" />
              <span className="h-3 w-3 rounded-xs bg-emerald-400 dark:bg-emerald-700" />
              <span className="h-3 w-3 rounded-xs bg-emerald-600 dark:bg-emerald-500" />
              <span className="h-3 w-3 rounded-xs bg-emerald-800 dark:bg-emerald-300" />
              <span>More</span>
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
                    aria-label={`${day.dateKey}: ${day.count} review${day.count === 1 ? "" : "s"}`}
                    title={`${day.dateKey}: ${day.count} review${day.count === 1 ? "" : "s"}`}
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
            {topics.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTopic(t)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  topic === t
                    ? "vibe-brand-bg"
                    : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-vibe-dim" />
            <input
              type="text"
              placeholder="Search decks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-52 rounded-lg border border-vibe-border bg-vibe-canvas py-1.5 pl-8 pr-3 text-xs focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none"
            />
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No vocabulary decks found"
          description="Create your first deck or capture highlighted words directly during IELTS Practice Mode."
          action={
            <Button variation="primary" onClick={() => setCreateOpen(true)}>
              Create Deck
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
                    <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                      {deck.topicTag}
                    </Badge>
                    {deck.dueCount > 0 && (
                      <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
                        {deck.dueCount} due
                      </Badge>
                    )}
                  </div>
                  <Heading level={5} className="mt-3 font-extrabold">
                    {deck.title}
                  </Heading>
                  <p className="mt-1 line-clamp-2 text-xs text-vibe-sub">
                    {deck.description || "Curated flashcard set for IELTS preparation."}
                  </p>
                  <div className="mt-4">
                    <div className="mb-1 flex justify-between text-[11px] font-semibold text-vibe-sub">
                      <span>
                        {deck.totalCards} card{deck.totalCards === 1 ? "" : "s"} · {deck.levelLabel}
                      </span>
                      <span className="font-mono">{pct}% mastered</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-vibe-muted">
                      <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-vibe-border pt-3">
                  <span className="truncate text-[11px] text-vibe-dim">
                    {deck.classroomTitle ?? deck.authorName}
                  </span>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/vocab/${deck.id}`}
                      className="text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
                    >
                      Manage
                    </Link>
                    <Link
                      href={`/vocab/${deck.id}/study`}
                      className="vibe-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs"
                    >
                      Study <ArrowRight className="h-3.5 w-3.5" />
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
        title="Create Vocabulary Deck"
        subtitle="Add cards manually or import straight from Quizlet TSV, CSV, or JSON."
      >
        <form onSubmit={handleCreate}>
          <Flex direction="column" gap="1rem">
            {error && <Alert variation="error">{error}</Alert>}
            <TextField
              label="Deck title"
              required
              placeholder="Academic Word List — Set 1"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <TextField label="Topic tag" value={topicTag} onChange={(e) => setTopicTag(e.target.value)} />
              </div>
              <div className="min-w-0">
                <TextField label="Level" value={levelLabel} onChange={(e) => setLevelLabel(e.target.value)} />
              </div>
            </div>
            <TextAreaField
              label="Description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {role !== "STUDENT" && classrooms.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <SelectField
                    label="Visibility"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as "PRIVATE" | "CLASSROOM")}
                  >
                    <option value="CLASSROOM">Share with Classroom</option>
                    <option value="PRIVATE">Private</option>
                  </SelectField>
                </div>
                {visibility === "CLASSROOM" && (
                  <div className="min-w-0">
                    <SelectField
                      label="Classroom"
                      value={classroomId}
                      onChange={(e) => setClassroomId(e.target.value)}
                    >
                      {classrooms.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                )}
              </div>
            )}
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                Create Deck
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

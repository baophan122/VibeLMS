"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import {
  ArrowLeft,
  Download,
  FileQuestion,
  Flame,
  Layers,
  Brain,
  Grid2x2,
  Headphones,
  Pencil,
  PenLine,
  Plus,
  Printer,
  Search,
  Settings,
  Trash2,
  Upload,
  Users,
  Volume2,
} from "lucide-react";
import { ModalDialog, PageHeader } from "@/components/ui";
import { FlashcardImportModal } from "@/components/vocab/FlashcardImportModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import { speakWithPiper, type PiperVoice } from "@/lib/vocab/tts-client";
import { getDisplayIpa } from "@/lib/vocab/ipa";
import { extractPartOfSpeechFromTerm } from "@/lib/vocab/pos-parser";
import { formatDateShort, getInitials } from "@/lib/utils";
import type { DeckVisibility } from "@/lib/vocab/deck-access";
import type { DeckStudentProgressRow, MissedWordRow } from "@/lib/vocab/teacher-progress";

export interface DeckCardItem {
  id: string;
  term: string;
  partOfSpeech: string | null;
  ipa: string | null;
  ipaUs: string | null;
  definition: string;
  exampleSentence: string | null;
  collocations: string[];
  synonyms: string[];
  state: number;
  stability: number;
  difficulty: number;
  isMastered: boolean;
  reps: number;
}

export function DeckDetailClient({
  role,
  classrooms = [],
  deck,
  canEdit,
  defaultVoice = "gb",
  initialCards,
  bestMatchMs,
  bestDictationAcc,
  hardCount = 0,
  studentProgress,
  mostMissedWords = [],
}: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  classrooms?: Array<{ id: string; title: string; isIeltsClass?: boolean }>;
  deck: {
    id: string;
    title: string;
    description: string;
    levelLabel: string;
    topicTag: string;
    visibility: DeckVisibility;
    classroomId: string | null;
    classroomTitle: string | null;
    newCardsPerDay: number;
  };
  canEdit: boolean;
  defaultVoice?: PiperVoice;
  initialCards: DeckCardItem[];
  bestMatchMs: number | null;
  bestDictationAcc: number | null;
  hardCount?: number;
  studentProgress?: DeckStudentProgressRow[];
  mostMissedWords?: MissedWordRow[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [cards, setCards] = useState(initialCards);
  const [deckMeta, setDeckMeta] = useState(deck);
  const [cardError, setCardError] = useState<string | null>(null);
  const [voice, setVoice] = useState<PiperVoice>(defaultVoice);
  const [activeTab, setActiveTab] = useState<"cards" | "progress">("cards");
  const [cardSearch, setCardSearch] = useState("");
  const [cardFilter, setCardFilter] = useState<"ALL" | "NEW" | "LEARNING" | "MASTERED">("ALL");

  useEffect(() => {
    setCards(initialCards);
  }, [initialCards]);

  useEffect(() => {
    setDeckMeta(deck);
  }, [deck]);

  // Deck Settings modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTitle, setSettingsTitle] = useState(deck.title);
  const [settingsDesc, setSettingsDesc] = useState(deck.description);
  const [settingsTopic, setSettingsTopic] = useState(deck.topicTag);
  const [settingsLevel, setSettingsLevel] = useState(deck.levelLabel);
  const [settingsNewPerDay, setSettingsNewPerDay] = useState(String(deck.newCardsPerDay));
  const [settingsVisibility, setSettingsVisibility] = useState<DeckVisibility>(deck.visibility);
  const [settingsClassroomId, setSettingsClassroomId] = useState(
    deck.classroomId ?? classrooms[0]?.id ?? "",
  );
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  function openDeckSettings() {
    setSettingsTitle(deckMeta.title);
    setSettingsDesc(deckMeta.description);
    setSettingsTopic(deckMeta.topicTag);
    setSettingsLevel(deckMeta.levelLabel);
    setSettingsNewPerDay(String(deckMeta.newCardsPerDay));
    setSettingsVisibility(deckMeta.visibility);
    setSettingsClassroomId(deckMeta.classroomId ?? classrooms[0]?.id ?? "");
    setSettingsError(null);
    setConfirmDelete(false);
    setSettingsOpen(true);
  }

  async function saveDeckSettings(e: FormEvent) {
    e.preventDefault();
    setSettingsError(null);
    setSettingsSavedMsg(null);
    if (role !== "STUDENT" && settingsVisibility === "CLASSROOM" && !settingsClassroomId) {
      setSettingsError(t.vocab.selectClassroomError);
      return;
    }
    const parsedPace = Number.parseInt(settingsNewPerDay, 10);
    setSettingsBusy(true);
    try {
      const payload: Record<string, unknown> = {
        title: settingsTitle.trim(),
        description: settingsDesc.trim(),
        topicTag: settingsTopic.trim() || "General",
        levelLabel: settingsLevel.trim() || "General",
        newCardsPerDay: Number.isFinite(parsedPace) && parsedPace >= 1 ? Math.min(200, parsedPace) : deckMeta.newCardsPerDay,
      };
      if (role !== "STUDENT") {
        payload.visibility = settingsVisibility;
        payload.classroomId = settingsVisibility === "CLASSROOM" ? settingsClassroomId : null;
      }
      const res = await fetch(`/api/vocab/decks/${deck.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setSettingsError(data.error ?? t.vocab.deckSettingsSaveError);
        return;
      }
      setDeckMeta({
        id: deck.id,
        title: data.deck.title,
        description: data.deck.description,
        levelLabel: data.deck.levelLabel,
        topicTag: data.deck.topicTag,
        visibility: data.deck.visibility as DeckVisibility,
        classroomId: data.deck.classroomId ?? null,
        classroomTitle: data.deck.classroom?.title ?? null,
        newCardsPerDay: data.deck.newCardsPerDay,
      });
      setSettingsSavedMsg(t.vocab.deckSaved);
      setSettingsOpen(false);
      router.refresh();
    } catch {
      setSettingsError(t.vocab.deckSettingsSaveError);
    } finally {
      setSettingsBusy(false);
    }
  }

  async function handleDeleteDeck() {
    setDeleteBusy(true);
    setSettingsError(null);
    try {
      const res = await fetch(`/api/vocab/decks/${deck.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setSettingsError(data.error ?? t.vocab.deckDeleteError);
        return;
      }
      router.push("/vocab");
      router.refresh();
    } catch {
      setSettingsError(t.vocab.deckDeleteError);
    } finally {
      setDeleteBusy(false);
    }
  }

  // Single add form (with one-time POS auto-deduction that respects a 2nd user edit)
  const [term, setTerm] = useState("");
  const [definition, setDefinition] = useState("");
  const [example, setExample] = useState("");
  const [ipa, setIpa] = useState("");
  const [ipaUs, setIpaUs] = useState("");
  const [pos, setPos] = useState("");
  const [busy, setBusy] = useState(false);
  const addPosAutoDeducedRef = useRef(false);
  const addPosTouchedRef = useRef(false);

  // Bulk import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  // Inline Edit Card modal
  const [editingCard, setEditingCard] = useState<DeckCardItem | null>(null);
  const [editTerm, setEditTerm] = useState("");
  const [editPos, setEditPos] = useState("");
  const [editDef, setEditDef] = useState("");
  const [editExample, setEditExample] = useState("");
  const [editIpa, setEditIpa] = useState("");
  const [editIpaUs, setEditIpaUs] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editCardError, setEditCardError] = useState<string | null>(null);
  const editPosAutoDeducedRef = useRef(false);
  const editPosTouchedRef = useRef(false);

  function tryDeduceAddPos(currentTerm: string): { term: string; pos: string } {
    if (addPosAutoDeducedRef.current || addPosTouchedRef.current || pos.trim()) {
      return { term: currentTerm, pos };
    }
    const res = extractPartOfSpeechFromTerm(currentTerm);
    if (res.extracted && res.partOfSpeech) {
      addPosAutoDeducedRef.current = true;
      setTerm(res.term);
      setPos(res.partOfSpeech);
      return { term: res.term, pos: res.partOfSpeech };
    }
    return { term: currentTerm, pos };
  }

  function tryDeduceEditPos(currentTerm: string): { term: string; pos: string } {
    if (editPosAutoDeducedRef.current || editPosTouchedRef.current || editPos.trim()) {
      return { term: currentTerm, pos: editPos };
    }
    const res = extractPartOfSpeechFromTerm(currentTerm);
    if (res.extracted && res.partOfSpeech) {
      editPosAutoDeducedRef.current = true;
      setEditTerm(res.term);
      setEditPos(res.partOfSpeech);
      return { term: res.term, pos: res.partOfSpeech };
    }
    return { term: currentTerm, pos: editPos };
  }

  function openEditCard(c: DeckCardItem) {
    setEditingCard(c);
    setEditTerm(c.term);
    setEditPos(c.partOfSpeech ?? "");
    setEditDef(c.definition);
    setEditExample(c.exampleSentence ?? "");
    setEditIpa(c.ipa ?? "");
    setEditIpaUs(c.ipaUs ?? "");
    setEditCardError(null);
    // If this card already saved a parenthetical POS in its term, treat it as user-confirmed (do not auto-strip on re-open)
    editPosAutoDeducedRef.current = extractPartOfSpeechFromTerm(c.term).extracted;
    editPosTouchedRef.current = Boolean(c.partOfSpeech?.trim());
  }

  async function saveCardEdit(e: FormEvent) {
    e.preventDefault();
    const resolved = tryDeduceEditPos(editTerm);
    if (!editingCard || !resolved.term.trim() || !editDef.trim()) return;
    setEditBusy(true);
    setEditCardError(null);
    try {
      const res = await fetch(`/api/vocab/decks/${deck.id}/cards/${editingCard.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: resolved.term.trim(),
          partOfSpeech: resolved.pos.trim() || null,
          definition: editDef.trim(),
          exampleSentence: editExample.trim() || null,
          ipa: editIpa.trim() || null,
          ipaUs: editIpaUs.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditCardError(data.error ?? t.vocab.cardSaveError);
        return;
      }
      setCards((prev) =>
        prev.map((row) =>
          row.id === editingCard.id
            ? {
                ...row,
                term: data.card.term,
                partOfSpeech: data.card.partOfSpeech,
                definition: data.card.definition,
                exampleSentence: data.card.exampleSentence,
                ipa: data.card.ipa,
                ipaUs: data.card.ipaUs,
              }
            : row,
        ),
      );
      setEditingCard(null);
      router.refresh();
    } catch {
      setEditCardError(t.vocab.cardSaveError);
    } finally {
      setEditBusy(false);
    }
  }

  async function addCard(e: FormEvent) {
    e.preventDefault();
    const resolved = tryDeduceAddPos(term);
    if (!resolved.term.trim() || !definition.trim()) return;
    setBusy(true);
    setCardError(null);
    try {
      const res = await fetch(`/api/vocab/decks/${deck.id}/cards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: resolved.term.trim(),
          definition,
          exampleSentence: example.trim() || undefined,
          ipa: ipa.trim() || undefined,
          ipaUs: ipaUs.trim() || undefined,
          partOfSpeech: resolved.pos.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCardError(data.error ?? t.vocab.cardSaveError);
        return;
      }
      setCards((prev) => [
        ...prev,
        {
          id: data.card.id,
          term: data.card.term,
          definition: data.card.definition,
          exampleSentence: data.card.exampleSentence,
          ipa: data.card.ipa,
          ipaUs: data.card.ipaUs ?? null,
          partOfSpeech: data.card.partOfSpeech,
          collocations: [],
          synonyms: [],
          state: 0,
          stability: 0,
          difficulty: 0,
          isMastered: false,
          reps: 0,
        },
      ]);
      setTerm("");
      setDefinition("");
      setExample("");
      setIpa("");
      setIpaUs("");
      setPos("");
      addPosAutoDeducedRef.current = false;
      addPosTouchedRef.current = false;
      router.refresh();
    } catch {
      setCardError(t.vocab.cardSaveError);
    } finally {
      setBusy(false);
    }
  }

  async function deleteCard(cardId: string) {
    setCardError(null);
    try {
      const res = await fetch(`/api/vocab/decks/${deck.id}/cards?cardId=${cardId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setCards((prev) => prev.filter((c) => c.id !== cardId));
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setCardError(data.error ?? t.vocab.cardDeleteError);
      }
    } catch {
      setCardError(t.vocab.cardDeleteError);
    }
  }

  async function refreshCardsAfterImport(importedCount: number) {
    setImportMsg(t.vocab.importedFlashcardsMsg.replace("{count}", String(importedCount)));
    setImportOpen(false);
    router.refresh();
    const refreshed = await fetch(`/api/vocab/decks/${deck.id}`);
    if (refreshed.ok) {
      const rd = await refreshed.json();
      setCards(
        rd.deck.cards.map((c: DeckCardItem & { progress: { state: number; stability: number; difficulty: number; isMastered: boolean; reps: number } | null }) => ({
          ...c,
          state: c.progress?.state ?? 0,
          stability: c.progress?.stability ?? 0,
          difficulty: c.progress?.difficulty ?? 0,
          isMastered: c.progress?.isMastered ?? false,
          reps: c.progress?.reps ?? 0,
        })),
      );
    }
  }

  const stateLabels = [
    t.vocab.stateNew,
    t.vocab.stateLearning,
    t.vocab.stateReview,
    t.vocab.stateRelearning,
  ];

  return (
    <div className="space-y-6">
      <Link
        href="/vocab"
        className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t.vocab.backToStudio}
      </Link>

      <PageHeader
        eyebrow={`${deckMeta.topicTag} · ${deckMeta.levelLabel}`}
        title={deckMeta.title}
        subtitle={deckMeta.description || `${cards.length} ${t.vocab.cardsUnit}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex rounded-lg border border-vibe-border bg-vibe-surface p-0.5 text-xs font-bold">
          <button
            type="button"
            onClick={() => setVoice("gb")}
            className={`min-h-[36px] rounded px-2.5 py-1 transition sm:min-h-0 ${voice === "gb" ? "vibe-brand-bg" : "text-vibe-sub"}`}
          >
            {t.vocab.ukVoice}
          </button>
          <button
            type="button"
            onClick={() => setVoice("us")}
            className={`min-h-[36px] rounded px-2.5 py-1 transition sm:min-h-0 ${voice === "us" ? "vibe-brand-bg" : "text-vibe-sub"}`}
          >
            {t.vocab.usVoice}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/vocab/decks/${deck.id}/export`}
            className="vibe-btn-secondary min-h-[38px] whitespace-nowrap px-3 py-1.5 text-xs sm:min-h-[2.125rem]"
          >
            <Download className="h-3.5 w-3.5" /> {t.common.exportCsv}
          </a>
          <Link
            href={`/vocab/${deck.id}/print`}
            className="vibe-btn-secondary min-h-[38px] whitespace-nowrap px-3 py-1.5 text-xs sm:min-h-[2.125rem]"
          >
            <Printer className="h-3.5 w-3.5" /> {t.common.printSheet}
          </Link>
          <Link
            href={`/vocab/${deck.id}/quiz`}
            className="vibe-btn-secondary min-h-[38px] whitespace-nowrap px-3 py-1.5 text-xs sm:min-h-[2.125rem]"
          >
            <FileQuestion className="h-3.5 w-3.5" /> {t.vocab.clozeQuizSheet}
          </Link>
          {hardCount > 0 && (
            <Link
              href={`/vocab/${deck.id}/study?mode=flashcards&filter=hard&voice=${voice}`}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300 sm:min-h-[2.125rem]"
            >
              <Flame className="h-3.5 w-3.5" /> {t.vocab.hardestWords} ({hardCount})
            </Link>
          )}
          {canEdit && (
            <>
              <Button size="small" onClick={openDeckSettings}>
                <Settings className="mr-1.5 h-3.5 w-3.5" /> {t.vocab.deckSettings}
              </Button>
              <Button size="small" onClick={() => setImportOpen(true)}>
                <Upload className="mr-1.5 h-3.5 w-3.5" /> {t.vocab.importFlashcards}
              </Button>
            </>
          )}
        </div>
      </div>

      {settingsSavedMsg && <Alert variation="success">{settingsSavedMsg}</Alert>}
      {importMsg && <Alert variation="success">{importMsg}</Alert>}
      {cardError && (
        <Alert variation="error" isDismissible onDismiss={() => setCardError(null)}>
          {cardError}
        </Alert>
      )}

      {/* 5 Quizlet-Style Study Modes */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            mode: "flashcards",
            title: t.vocab.modeFlashcards,
            desc: t.vocab.modeFlashcardsDesc,
            icon: Layers,
            color: "var(--vibe-primary, #1D4E89)",
            meta: `${cards.length} ${t.vocab.cardsUnit}`,
          },
          {
            mode: "learn",
            title: t.vocab.modeLearn,
            desc: t.vocab.modeLearnDesc,
            icon: Brain,
            color: "var(--vibe-secondary, #0E7490)",
            meta: t.vocab.modeLearnMeta,
          },
          {
            mode: "match",
            title: t.vocab.modeMatch,
            desc: t.vocab.modeMatchDesc,
            icon: Grid2x2,
            color: "#7C3AED",
            meta:
              bestMatchMs != null
                ? `${t.vocab.bestLabel}: ${(bestMatchMs / 1000).toFixed(1)}s`
                : t.vocab.noRecordYet,
          },
          {
            mode: "dictation",
            title: t.vocab.modeDictation,
            desc: t.vocab.modeDictationDesc,
            icon: Headphones,
            color: "#059669",
            meta:
              bestDictationAcc != null
                ? `${t.vocab.bestLabel}: ${Math.round(bestDictationAcc)}%`
                : t.vocab.modeDictationMeta,
          },
          {
            mode: "cloze",
            title: t.vocab.modeCloze,
            desc: t.vocab.modeClozeDesc,
            icon: PenLine,
            color: "#D97706",
            meta: `${cards.filter((c) => Boolean(c.exampleSentence)).length} ${t.vocab.cardsUnit}`,
          },
        ].map((m) => (
          <Link
            key={m.mode}
            href={`/vocab/${deck.id}/study?mode=${m.mode}&voice=${voice}`}
            className="group"
          >
            <Card variation="outlined" padding="1.25rem" className="h-full transition hover:border-[var(--vibe-primary,#1D4E89)] hover:shadow-md">
              <div
                className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: m.color }}
              >
                <m.icon className="h-5 w-5" />
              </div>
              <div className="text-sm font-extrabold text-vibe-ink group-hover:text-[var(--vibe-primary,#1D4E89)] dark:group-hover:text-[#93C5FD]">
                {m.title}
              </div>
              <p className="mt-1 text-xs text-vibe-sub">{m.desc}</p>
              <div className="mt-3 font-mono text-[11px] font-bold text-[var(--vibe-secondary,#0E7490)]">{m.meta}</div>
            </Card>
          </Link>
        ))}
      </div>

      {/* Add Card Form (Owner / Admin) */}
      {canEdit && (
        <Card variation="outlined" padding="1.25rem">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <Heading level={6} className="text-xs font-bold uppercase tracking-wider text-vibe-sub">
              {t.vocab.quickAddCard}
            </Heading>
            <span className="text-[11px] text-vibe-dim">{t.vocab.autoPosHint}</span>
          </div>
          <form onSubmit={addCard} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="min-w-0 lg:col-span-2">
              <TextField
                label={t.vocab.term}
                required
                placeholder="wood (noun)"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                onBlur={() => tryDeduceAddPos(term)}
              />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <TextField
                label={t.vocab.partOfSpeech}
                placeholder="noun"
                value={pos}
                onChange={(e) => {
                  addPosTouchedRef.current = true;
                  setPos(e.target.value);
                }}
              />
            </div>
            <div className="min-w-0 lg:col-span-1">
              <TextField
                label="IPA (UK)"
                placeholder="/ˌɒb.səˈles.əns/"
                value={ipa}
                onChange={(e) => setIpa(e.target.value)}
              />
            </div>
            <div className="min-w-0 lg:col-span-1">
              <TextField
                label="IPA (US)"
                placeholder="/ˌɑːb.səˈles.əns/"
                value={ipaUs}
                onChange={(e) => setIpaUs(e.target.value)}
              />
            </div>
            <div className="min-w-0 sm:col-span-2 lg:col-span-3">
              <TextField
                label={t.vocab.definition}
                required
                placeholder="Present, appearing, or found everywhere."
                value={definition}
                onChange={(e) => setDefinition(e.target.value)}
              />
            </div>
            <div className="min-w-0 sm:col-span-2 lg:col-span-2">
              <TextField
                label={t.vocab.exampleSentence}
                placeholder="Smartphones are ubiquitous in classrooms."
                value={example}
                onChange={(e) => setExample(e.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" variation="primary" isFullWidth isLoading={busy}>
                <Plus className="mr-1 h-4 w-4" /> {t.vocab.addCard}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Tabs (when teacher/admin can view Student Progress) */}
      {studentProgress && (
        <div className="flex w-fit max-w-full flex-wrap gap-1.5 rounded-xl border border-vibe-border bg-vibe-surface p-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("cards")}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition sm:min-h-0 ${
              activeTab === "cards"
                ? "vibe-brand-bg shadow-xs"
                : "text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
            }`}
          >
            <Layers className="h-3.5 w-3.5" /> {t.vocab.cardsInDeck} ({cards.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("progress")}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition sm:min-h-0 ${
              activeTab === "progress"
                ? "vibe-brand-bg shadow-xs"
                : "text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
            }`}
          >
            <Users className="h-3.5 w-3.5" /> {t.vocab.studentProgressTab} ({studentProgress.length})
          </button>
        </div>
      )}

      {/* Student Progress View (Teacher / Admin) */}
      {studentProgress && activeTab === "progress" ? (
        <div className="space-y-5">
          <Card variation="outlined" padding="0" className="overflow-x-auto">
            <div className="border-b border-vibe-border px-5 py-4">
              <Heading level={5} className="font-bold">
                {t.vocab.studentProgressTab}
              </Heading>
              <p className="mt-0.5 text-xs text-vibe-sub">{t.vocab.studentProgressSub}</p>
            </div>
            {studentProgress.length === 0 ? (
              <div className="p-6 text-center text-sm text-vibe-sub">
                {t.vocab.noStudentActivity}
              </div>
            ) : (
              <Table highlightOnHover variation="striped" className="min-w-[660px]">
                <TableHead>
                  <TableRow>
                    <TableCell as="th">{t.vocab.colStudent}</TableCell>
                    <TableCell as="th">{t.vocab.colMastered}</TableCell>
                    <TableCell as="th">{t.vocab.colDue}</TableCell>
                    <TableCell as="th">{t.vocab.colLast7d}</TableCell>
                    <TableCell as="th">{t.vocab.colLastStudied}</TableCell>
                    <TableCell as="th">{t.vocab.colMatchBest}</TableCell>
                    <TableCell as="th">{t.vocab.colDictationBest}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {studentProgress.map((row) => {
                    const pct = cards.length > 0 ? Math.round((row.masteredCount / cards.length) * 100) : 0;
                    return (
                      <TableRow key={row.studentId}>
                        <TableCell>
                          <Link
                            href={`/profile/${row.studentId}`}
                            className="flex items-center gap-2.5 hover:underline"
                          >
                            {row.avatarFileId ? (
                              <img
                                src={`/api/files/${row.avatarFileId}`}
                                alt={row.name}
                                className="h-7 w-7 shrink-0 rounded-full border border-vibe-border object-cover"
                              />
                            ) : (
                              <div
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                                style={{ backgroundColor: row.avatarColor }}
                              >
                                {getInitials(row.name)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold">{row.name}</div>
                              <div className="truncate text-[11px] text-vibe-dim">{row.email}</div>
                            </div>
                          </Link>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-vibe-muted">
                              <div
                                className="h-full rounded-full bg-emerald-600"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="whitespace-nowrap font-mono text-xs font-bold">
                              {row.masteredCount}/{cards.length} ({pct}%)
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{row.dueCount}</TableCell>
                        <TableCell className="font-mono text-xs">{row.reviews7d}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-vibe-sub">
                          {row.lastStudiedAt ? formatDateShort(row.lastStudiedAt, locale) : t.vocab.neverStudied}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.bestMatchMs != null ? `${(row.bestMatchMs / 1000).toFixed(1)}s` : "—"}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.bestDictationAcc != null ? `${Math.round(row.bestDictationAcc)}%` : "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card>

          <Card variation="outlined" padding="1.25rem" className="overflow-x-auto">
            <div className="mb-3">
              <Heading level={5} className="font-bold">
                {t.vocab.mostMissedWords}
              </Heading>
              <p className="mt-0.5 text-xs text-vibe-sub">{t.vocab.mostMissedWordsSub}</p>
            </div>
            {mostMissedWords.length === 0 ? (
              <p className="text-sm text-vibe-sub">{t.vocab.noMissedWords}</p>
            ) : (
              <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-vibe-border text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    <th className="py-2 pr-3">{t.vocab.term}</th>
                    <th className="py-2 pr-3">{t.vocab.partOfSpeech}</th>
                    <th className="py-2 pr-3">{t.vocab.colMissed}</th>
                    <th className="py-2">{t.vocab.colMissRate}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vibe-border">
                  {mostMissedWords.map((w) => (
                    <tr key={w.cardId}>
                      <td className="py-2.5 pr-3 text-sm font-bold text-vibe-ink">{w.term}</td>
                      <td className="py-2.5 pr-3 text-vibe-sub">{w.partOfSpeech ?? "—"}</td>
                      <td className="py-2.5 pr-3 font-mono text-vibe-sub">
                        {w.missedCount}/{w.totalReviews}
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-vibe-muted">
                            <div
                              className={`h-full rounded-full ${
                                w.missRatePct >= 50
                                  ? "bg-rose-600"
                                  : w.missRatePct >= 25
                                    ? "bg-amber-500"
                                    : "bg-emerald-600"
                              }`}
                              style={{ width: `${w.missRatePct}%` }}
                            />
                          </div>
                          <span className="font-mono font-bold text-vibe-ink">{w.missRatePct}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      ) : (
      <>
      {/* Card List */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Heading level={5} className="font-bold">
            {t.vocab.cardsInDeck} ({cards.length})
          </Heading>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { key: "ALL", label: t.vocab.filterAll },
                  { key: "NEW", label: t.vocab.filterNew },
                  { key: "LEARNING", label: t.vocab.filterLearning },
                  { key: "MASTERED", label: t.vocab.filterMastered },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setCardFilter(f.key)}
                  className={`min-h-[36px] rounded-full px-2.5 py-1 text-[11px] font-bold transition sm:min-h-0 ${
                    cardFilter === f.key
                      ? "vibe-brand-bg"
                      : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute left-2.5 top-3 h-3.5 w-3.5 text-vibe-dim sm:top-1.5" />
              <input
                type="text"
                placeholder={t.vocab.searchCards}
                value={cardSearch}
                onChange={(e) => setCardSearch(e.target.value)}
                className="min-h-[38px] w-full rounded-lg border border-vibe-border bg-vibe-canvas py-1 pl-8 pr-2.5 text-xs focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0 sm:w-40"
              />
            </div>
          </div>
        </div>
        {cards
          .filter((c) => {
            if (cardFilter === "NEW" && c.reps > 0) return false;
            if (cardFilter === "MASTERED" && !c.isMastered) return false;
            if (cardFilter === "LEARNING" && (c.reps === 0 || c.isMastered)) return false;
            const q = cardSearch.trim().toLowerCase();
            if (
              q &&
              !c.term.toLowerCase().includes(q) &&
              !c.definition.toLowerCase().includes(q)
            ) {
              return false;
            }
            return true;
          })
          .map((c) => {
            const displayedIpa = getDisplayIpa(c, voice);
            return (
          <Card key={c.id} variation="outlined" padding="1rem">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => speakWithPiper(c.term, voice)}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] text-[var(--vibe-primary,#1D4E89)] transition hover:opacity-80 dark:text-[#93C5FD] sm:h-7 sm:w-7"
                    aria-label={`Pronounce ${c.term} (${voice === "gb" ? "UK" : "US"})`}
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                  <span className="break-words text-base font-extrabold text-vibe-ink">{c.term}</span>
                  {c.partOfSpeech && (
                    <span className="rounded-md bg-vibe-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-vibe-sub">
                      {c.partOfSpeech}
                    </span>
                  )}
                  {displayedIpa.value && (
                    <span className="inline-flex items-center gap-1 font-mono text-xs text-vibe-dim">
                      <span className="rounded bg-[var(--vibe-secondary,#0E7490)]/12 px-1 py-0.5 text-[9px] font-extrabold text-[var(--vibe-secondary,#0E7490)]">
                        {displayedIpa.variant}
                      </span>
                      {displayedIpa.value}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-vibe-ink">{c.definition}</p>
                {c.exampleSentence && (
                  <p className="mt-2 border-l-2 border-vibe-border pl-2.5 text-xs leading-relaxed text-vibe-sub">
                    &ldquo;{c.exampleSentence}&rdquo;
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge
                  size="small"
                  variation={c.isMastered ? "success" : c.reps > 0 ? "info" : undefined}
                >
                  {c.isMastered ? t.vocab.mastered : stateLabels[c.state] ?? t.vocab.stateNew}
                </Badge>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditCard(c)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded text-vibe-dim hover:text-[var(--vibe-primary,#1D4E89)] sm:h-auto sm:w-auto sm:p-1"
                      aria-label={`Edit ${c.term}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCard(c.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded text-vibe-dim hover:text-red-600 sm:h-auto sm:w-auto sm:p-1"
                      aria-label={`Delete ${c.term}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </Card>
          );
        })}
      </div>
      </>
      )}

      {/* Knowt-style Import Flashcards Modal */}
      <FlashcardImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        mode="existing-deck"
        deckId={deck.id}
        onSuccess={(res) => refreshCardsAfterImport(res.imported)}
      />

      {/* Inline Edit Card Modal */}
      <ModalDialog
        open={Boolean(editingCard)}
        onClose={() => setEditingCard(null)}
        title={t.vocab.editCard}
        subtitle={editingCard ? editingCard.term : ""}
      >
        <form onSubmit={saveCardEdit}>
          <Flex direction="column" gap="0.875rem">
            {editCardError && <Alert variation="error">{editCardError}</Alert>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <TextField
                  label={t.vocab.term}
                  required
                  value={editTerm}
                  onChange={(e) => setEditTerm(e.target.value)}
                  onBlur={() => tryDeduceEditPos(editTerm)}
                />
              </div>
              <div className="min-w-0">
                <TextField
                  label={t.vocab.partOfSpeech}
                  value={editPos}
                  onChange={(e) => {
                    editPosTouchedRef.current = true;
                    setEditPos(e.target.value);
                  }}
                />
              </div>
            </div>
            <TextField label={t.vocab.definition} required value={editDef} onChange={(e) => setEditDef(e.target.value)} />
            <TextField label={t.vocab.exampleSentence} value={editExample} onChange={(e) => setEditExample(e.target.value)} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <TextField label="IPA (UK)" value={editIpa} onChange={(e) => setEditIpa(e.target.value)} />
              </div>
              <div className="min-w-0">
                <TextField label="IPA (US)" value={editIpaUs} onChange={(e) => setEditIpaUs(e.target.value)} />
              </div>
            </div>
            <Flex justifyContent="flex-end" gap="0.625rem" marginTop="0.25rem">
              <Button onClick={() => setEditingCard(null)}>{t.common.cancel}</Button>
              <Button type="submit" variation="primary" isLoading={editBusy}>
                {t.vocab.saveChanges}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      {/* Deck Settings & Delete Modal */}
      <ModalDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={t.vocab.deckSettings}
        subtitle={t.vocab.deckSettingsSub}
      >
        <form onSubmit={saveDeckSettings}>
          <Flex direction="column" gap="0.875rem">
            {settingsError && <Alert variation="error">{settingsError}</Alert>}
            <TextField
              label={t.vocab.deckTitle}
              required
              value={settingsTitle}
              onChange={(e) => setSettingsTitle(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="min-w-0">
                <TextField
                  label={t.vocab.topicTag}
                  value={settingsTopic}
                  onChange={(e) => setSettingsTopic(e.target.value)}
                />
              </div>
              <div className="min-w-0">
                <TextField
                  label={t.vocab.level}
                  value={settingsLevel}
                  onChange={(e) => setSettingsLevel(e.target.value)}
                />
              </div>
              <div className="min-w-0">
                <TextField
                  label={t.vocab.dailyNewCards}
                  type="number"
                  min={1}
                  max={200}
                  value={settingsNewPerDay}
                  onChange={(e) => setSettingsNewPerDay(e.target.value)}
                />
              </div>
            </div>
            <TextAreaField
              label={t.vocab.description}
              rows={2}
              value={settingsDesc}
              onChange={(e) => setSettingsDesc(e.target.value)}
            />
            {role !== "STUDENT" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className={settingsVisibility === "CLASSROOM" ? "min-w-0" : "min-w-0 sm:col-span-2"}>
                  <SelectField
                    label={t.vocab.visibility}
                    value={settingsVisibility}
                    onChange={(e) => setSettingsVisibility(e.target.value as DeckVisibility)}
                  >
                    {classrooms.length > 0 && (
                      <option value="CLASSROOM">{t.vocab.shareWithClassroom}</option>
                    )}
                    <option value="GENERAL_STUDENTS">{t.vocab.generalStudentsVisibility}</option>
                    <option value="PUBLIC_TEMPLATE">{t.vocab.publicTemplate}</option>
                    <option value="PRIVATE">{t.vocab.privateDeck}</option>
                  </SelectField>
                </div>
                {settingsVisibility === "CLASSROOM" && classrooms.length > 0 && (
                  <div className="min-w-0">
                    <SelectField
                      label={t.vocab.classroom}
                      value={settingsClassroomId}
                      onChange={(e) => setSettingsClassroomId(e.target.value)}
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

            <Flex justifyContent="space-between" alignItems="center" wrap="wrap" gap="0.625rem" marginTop="0.5rem">
              <div>
                {!confirmDelete ? (
                  <Button
                    type="button"
                    variation="link"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <span className="inline-flex items-center gap-1 text-red-600">
                      <Trash2 className="h-3.5 w-3.5" /> {t.vocab.deleteDeck}
                    </span>
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                    <span className="font-semibold">{t.vocab.deleteDeckConfirmTitle}</span>
                    <Button
                      type="button"
                      size="small"
                      variation="destructive"
                      isLoading={deleteBusy}
                      onClick={handleDeleteDeck}
                    >
                      {t.vocab.confirmDeleteDeck}
                    </Button>
                    <Button type="button" size="small" onClick={() => setConfirmDelete(false)}>
                      {t.common.cancel}
                    </Button>
                  </div>
                )}
              </div>
              <Flex gap="0.625rem">
                <Button type="button" onClick={() => setSettingsOpen(false)}>
                  {t.common.cancel}
                </Button>
                <Button type="submit" variation="primary" isLoading={settingsBusy}>
                  {t.vocab.saveChanges}
                </Button>
              </Flex>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </div>
  );
}

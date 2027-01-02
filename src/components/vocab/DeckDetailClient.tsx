"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
  ArrowRight,
  AudioLines,
  CheckSquare,
  ChevronDown,
  Copy,
  Download,
  FileQuestion,
  Flame,
  FolderInput,
  Layers,
  Loader2,
  Brain,
  Grid2x2,
  Headphones,
  Mic,
  Pencil,
  PenLine,
  Plus,
  Printer,
  Radio,
  Search,
  Settings,
  Trash2,
  Turtle,
  Upload,
  Users,
  Volume2,
} from "lucide-react";
import { ConfirmDialog, ModalDialog, PageHeader, UserAvatar } from "@/components/ui";
import { AudienceSelector } from "@/components/ui/AudienceSelector";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { handleTabListKeyDown } from "@/lib/ui/tablist";

const FlashcardImportModal = dynamic(
  () => import("@/components/vocab/FlashcardImportModal").then((m) => m.FlashcardImportModal),
  { ssr: false },
);
import {
  speakWithPiper,
  stopActiveAudio,
  type AudioPlaybackState,
  type PiperVoice,
} from "@/lib/vocab/tts-client";
import { getDisplayIpa } from "@/lib/vocab/ipa";
import { extractPartOfSpeechFromTerm } from "@/lib/vocab/pos-parser";
import { DEFAULT_GENERAL_LABELS } from "@/lib/i18n/auto-content";
import { formatDateShort } from "@/lib/utils";
import { normalizeAudienceScope } from "@/lib/auth/audience-types";
import { normalizeDeckVisibility, type DeckVisibility } from "@/lib/vocab/deck-access";
import type { DeckStudentProgressRow, MissedWordRow } from "@/lib/vocab/teacher-progress";

export interface DeckCardItem {
  id: string;
  term: string;
  partOfSpeech: string | null;
  ipa: string | null;
  ipaUs: string | null;
  definition: string;
  exampleSentence: string | null;
  exampleTranslation: string | null;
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
  directStudents = [],
  editableDecks = [],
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
  directStudents?: Array<{ id: string; name: string; email: string }>;
  editableDecks?: Array<{ id: string; title: string }>;
  deck: {
    id: string;
    title: string;
    description: string;
    levelLabel: string;
    topicTag: string;
    visibility: DeckVisibility;
    classroomId: string | null;
    classroomTitle: string | null;
    targetStudentId?: string | null;
    targetStudentName?: string | null;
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
  const [audioKey, setAudioKey] = useState<string | null>(null);
  const [audioSpeed, setAudioSpeed] = useState<"normal" | "slow" | null>(null);
  const [audioState, setAudioState] = useState<AudioPlaybackState>("idle");
  const audioPlaySeqRef = useRef(0);
  const [activeTab, setActiveTab] = useState<"cards" | "progress">("cards");
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportTriggerRef = useRef<HTMLButtonElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const firstItem = exportMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    firstItem?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setExportMenuOpen(false);
        exportTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [exportMenuOpen]);

  // Bulk card selection & actions
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<string | null>(null);
  const [bulkModalMode, setBulkModalMode] = useState<"copy" | "move" | null>(null);
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false);
  const [targetDeckId, setTargetDeckId] = useState(editableDecks[0]?.id ?? "");

  useEffect(() => {
    try {
      const savedVoice = localStorage.getItem("vibelms-vocab-voice");
      if (savedVoice === "gb" || savedVoice === "us") setVoice(savedVoice);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => () => stopActiveAudio(), []);

  function updateVoice(next: PiperVoice) {
    setVoice(next);
    try {
      localStorage.setItem("vibelms-vocab-voice", next);
    } catch {
      // ignore storage errors
    }
  }

  async function playCardAudio(key: string, text: string, slow = false) {
    const seq = ++audioPlaySeqRef.current;
    setAudioKey(key);
    setAudioSpeed(slow ? "slow" : "normal");
    await speakWithPiper(text, voice, {
      rate: slow ? 0.72 : 1,
      onStateChange: (next) => {
        if (audioPlaySeqRef.current !== seq) return;
        setAudioState(next);
        if (next === "idle") {
          setAudioKey(null);
          setAudioSpeed(null);
        }
      },
    });
    if (audioPlaySeqRef.current === seq) {
      setAudioState("idle");
      setAudioKey(null);
      setAudioSpeed(null);
    }
  }

  function toggleCardSelected(cardId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  }

  function resolveBulkCardError(code?: string): string {
    switch (code) {
      case "BULK_CARDS_EMPTY":
      case "DECK_NOT_FOUND":
      case "FORBIDDEN":
      case "INVALID_BULK_REQUEST":
      case "INVALID_TARGET_DECK":
      default:
        return t.vocab.bulkActionError;
    }
  }

  async function runBulkAction(action: "delete" | "copy" | "move", destinationId?: string) {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    setCardError(null);
    setBulkFeedback(null);
    try {
      const res = await fetch(`/api/vocab/decks/${deck.id}/cards/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          cardIds: ids,
          ...(destinationId ? { targetDeckId: destinationId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCardError(resolveBulkCardError(data?.code));
        return;
      }
      if (action === "delete" || action === "move") {
        const idSet = new Set(ids);
        setCards((prev) => prev.filter((c) => !idSet.has(c.id)));
      }
      setSelectedIds(new Set());
      setBulkModalMode(null);
      setSelectMode(false);
      setBulkFeedback(
        action === "delete"
          ? `${t.vocab.bulkDeletedMsg} (${data.count ?? ids.length})`
          : action === "copy"
            ? `${t.vocab.bulkCopiedMsg} (${data.count ?? ids.length})`
            : `${t.vocab.bulkMovedMsg} (${data.count ?? ids.length})`,
      );
    } catch {
      setCardError(t.vocab.bulkActionError);
    } finally {
      setBulkBusy(false);
    }
  }
  const [cardSearch, setCardSearch] = useState("");
  const deferredCardSearch = useDeferredValue(cardSearch);
  const [cardFilter, setCardFilter] = useState<"ALL" | "NEW" | "LEARNING" | "MASTERED">("ALL");

  const filteredCards = useMemo(() => {
    const q = deferredCardSearch.trim().toLowerCase();
    return cards.filter((c) => {
      if (cardFilter === "NEW" && c.reps > 0) return false;
      if (cardFilter === "MASTERED" && !c.isMastered) return false;
      if (cardFilter === "LEARNING" && (c.reps === 0 || c.isMastered)) return false;
      if (q && !c.term.toLowerCase().includes(q) && !c.definition.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [cards, cardFilter, deferredCardSearch]);

  const allFilteredSelected = useMemo(
    () => filteredCards.length > 0 && filteredCards.every((c) => selectedIds.has(c.id)),
    [filteredCards, selectedIds],
  );

  const clozeCardCount = useMemo(
    () => cards.filter((c) => Boolean(c.exampleSentence)).length,
    [cards],
  );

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
  const [settingsVisibility, setSettingsVisibility] = useState<DeckVisibility>(
    normalizeDeckVisibility(deck.visibility),
  );
  const [settingsClassroomId, setSettingsClassroomId] = useState(
    deck.classroomId ?? classrooms[0]?.id ?? "",
  );
  const [settingsTargetStudentId, setSettingsTargetStudentId] = useState(
    deck.targetStudentId ?? directStudents[0]?.id ?? "",
  );
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteCardTarget, setDeleteCardTarget] = useState<{ id: string; term: string } | null>(null);
  const [deletingCard, setDeletingCard] = useState(false);

  function openDeckSettings() {
    setSettingsTitle(deckMeta.title);
    setSettingsDesc(deckMeta.description);
    setSettingsTopic(deckMeta.topicTag);
    setSettingsLevel(deckMeta.levelLabel);
    setSettingsNewPerDay(String(deckMeta.newCardsPerDay));
    setSettingsVisibility(normalizeDeckVisibility(deckMeta.visibility));
    setSettingsClassroomId(deckMeta.classroomId ?? classrooms[0]?.id ?? "");
    setSettingsTargetStudentId(deckMeta.targetStudentId ?? directStudents[0]?.id ?? "");
    setSettingsError(null);
    setConfirmDelete(false);
    setSettingsOpen(true);
  }

  async function saveDeckSettings(e: FormEvent) {
    e.preventDefault();
    if (settingsBusy) return;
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
        topicTag: settingsTopic.trim() || DEFAULT_GENERAL_LABELS[locale],
        levelLabel: settingsLevel.trim() || DEFAULT_GENERAL_LABELS[locale],
        newCardsPerDay: Number.isFinite(parsedPace) && parsedPace >= 1 ? Math.min(200, parsedPace) : deckMeta.newCardsPerDay,
      };
      if (role !== "STUDENT") {
        payload.visibility = settingsVisibility;
        payload.classroomId = settingsVisibility === "CLASSROOM" ? settingsClassroomId : null;
        payload.targetStudentId =
          settingsVisibility === "DIRECT_STUDENT" ? settingsTargetStudentId : null;
      }
      const res = await fetch(`/api/vocab/decks/${deck.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.deck) {
        setSettingsError(data?.error ?? t.vocab.deckSettingsSaveError);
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
        targetStudentId: data.deck.targetStudentId ?? null,
        targetStudentName:
          directStudents.find((s) => s.id === data.deck.targetStudentId)?.name ?? null,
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
    if (deleteBusy) return;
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
  const [exampleVi, setExampleVi] = useState("");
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
  const [editExampleVi, setEditExampleVi] = useState("");
  const [editIpa, setEditIpa] = useState("");
  const [editIpaUs, setEditIpaUs] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editCardError, setEditCardError] = useState<string | null>(null);
  const editPosAutoDeducedRef = useRef(false);
  const editPosTouchedRef = useRef(false);
  const addIpaReqRef = useRef(0);
  const editIpaReqRef = useRef(0);

  async function autoFillAddIpa(cleanTerm: string) {
    const trimmed = cleanTerm.trim();
    if (!trimmed || (ipa.trim() && ipaUs.trim())) return;
    const reqId = ++addIpaReqRef.current;
    try {
      const res = await fetch(`/api/vocab/ipa?term=${encodeURIComponent(trimmed)}`);
      if (!res.ok || addIpaReqRef.current !== reqId) return;
      const data = (await res.json()) as { ipa?: string | null; ipaUs?: string | null };
      if (addIpaReqRef.current !== reqId) return;
      if (data.ipa) setIpa((prev) => prev.trim() || data.ipa || "");
      if (data.ipaUs) setIpaUs((prev) => prev.trim() || data.ipaUs || "");
    } catch {
      // non-fatal
    }
  }

  async function autoFillEditIpa(cleanTerm: string) {
    const trimmed = cleanTerm.trim();
    if (!trimmed || (editIpa.trim() && editIpaUs.trim())) return;
    const reqId = ++editIpaReqRef.current;
    try {
      const res = await fetch(`/api/vocab/ipa?term=${encodeURIComponent(trimmed)}`);
      if (!res.ok || editIpaReqRef.current !== reqId) return;
      const data = (await res.json()) as { ipa?: string | null; ipaUs?: string | null };
      if (editIpaReqRef.current !== reqId) return;
      if (data.ipa) setEditIpa((prev) => prev.trim() || data.ipa || "");
      if (data.ipaUs) setEditIpaUs((prev) => prev.trim() || data.ipaUs || "");
    } catch {
      // non-fatal
    }
  }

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
    setEditExampleVi(c.exampleTranslation ?? "");
    setEditIpa(c.ipa ?? "");
    setEditIpaUs(c.ipaUs ?? "");
    setEditCardError(null);
    // If this card already saved a parenthetical POS in its term, treat it as user-confirmed (do not auto-strip on re-open)
    editPosAutoDeducedRef.current = extractPartOfSpeechFromTerm(c.term).extracted;
    editPosTouchedRef.current = Boolean(c.partOfSpeech?.trim());
  }

  async function saveCardEdit(e: FormEvent) {
    e.preventDefault();
    if (editBusy) return;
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
          exampleTranslation: editExampleVi.trim() || null,
          ipa: editIpa.trim() || null,
          ipaUs: editIpaUs.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.card) {
        setEditCardError(data?.error ?? t.vocab.cardSaveError);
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
                exampleTranslation: data.card.exampleTranslation ?? null,
                ipa: data.card.ipa,
                ipaUs: data.card.ipaUs,
              }
            : row,
        ),
      );
      setEditingCard(null);
    } catch {
      setEditCardError(t.vocab.cardSaveError);
    } finally {
      setEditBusy(false);
    }
  }

  async function addCard(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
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
          exampleTranslation: exampleVi.trim() || undefined,
          ipa: ipa.trim() || undefined,
          ipaUs: ipaUs.trim() || undefined,
          partOfSpeech: resolved.pos.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.card) {
        setCardError(data?.error ?? t.vocab.cardSaveError);
        return;
      }
      setCards((prev) => [
        ...prev,
        {
          id: data.card.id,
          term: data.card.term,
          definition: data.card.definition,
          exampleSentence: data.card.exampleSentence,
          exampleTranslation: data.card.exampleTranslation ?? null,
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
      setExampleVi("");
      setIpa("");
      setIpaUs("");
      setPos("");
      addPosAutoDeducedRef.current = false;
      addPosTouchedRef.current = false;
    } catch {
      setCardError(t.vocab.cardSaveError);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteSingleCard() {
    if (deletingCard || !deleteCardTarget) return;
    setDeletingCard(true);
    setCardError(null);
    try {
      const res = await fetch(`/api/vocab/decks/${deck.id}/cards?cardId=${deleteCardTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setCards((prev) => prev.filter((c) => c.id !== deleteCardTarget.id));
        setDeleteCardTarget(null);
      } else {
        const data = await res.json().catch(() => ({}));
        setCardError(data?.error ?? t.vocab.cardDeleteError);
        setDeleteCardTarget(null);
      }
    } catch {
      setCardError(t.vocab.cardDeleteError);
      setDeleteCardTarget(null);
    } finally {
      setDeletingCard(false);
    }
  }

  async function refreshCardsAfterImport(importedCount: number) {
    setImportMsg(t.vocab.importedFlashcardsMsg.replace("{count}", String(importedCount)));
    setImportOpen(false);
    try {
      const refreshed = await fetch(`/api/vocab/decks/${deck.id}`);
      const rd = await refreshed.json().catch(() => ({}));
      if (refreshed.ok && Array.isArray(rd?.deck?.cards)) {
        setCards(
          rd.deck.cards.map(
            (
              c: DeckCardItem & {
                progress: {
                  state: number;
                  stability: number;
                  difficulty: number;
                  isMastered: boolean;
                  reps: number;
                } | null;
              },
            ) => ({
              ...c,
              state: c.progress?.state ?? 0,
              stability: c.progress?.stability ?? 0,
              difficulty: c.progress?.difficulty ?? 0,
              isMastered: Boolean(c.progress?.isMastered) && (c.progress?.reps ?? 0) >= 2,
              reps: c.progress?.reps ?? 0,
            }),
          ),
        );
      } else {
        setCardError(rd?.error ?? t.vocab.cardSaveError);
      }
    } catch {
      setCardError(t.vocab.cardSaveError);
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
        className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-[36px]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t.vocab.backToStudio}
      </Link>

      <PageHeader
        eyebrow={`${deckMeta.topicTag} · ${deckMeta.levelLabel}`}
        title={deckMeta.title}
        subtitle={
          deckMeta.description ||
          `${cards.length} ${pickCountUnit(cards.length, t.vocab.cardSingular, t.vocab.cardsUnit, locale)}`
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="vibe-segmented" role="group" aria-label={t.admin.defaultVoiceLabel}>
          <button
            type="button"
            aria-pressed={voice === "gb"}
            onClick={() => updateVoice("gb")}
            className={`vibe-segmented-btn ${voice === "gb" ? "vibe-segmented-btn-active" : ""}`}
          >
            {t.vocab.ukVoice}
          </button>
          <button
            type="button"
            aria-pressed={voice === "us"}
            onClick={() => updateVoice("us")}
            className={`vibe-segmented-btn ${voice === "us" ? "vibe-segmented-btn-active" : ""}`}
          >
            {t.vocab.usVoice}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button
              ref={exportTriggerRef}
              type="button"
              aria-expanded={exportMenuOpen}
              aria-haspopup="menu"
              onClick={() => setExportMenuOpen((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setExportMenuOpen(true);
                }
              }}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <Printer className="h-3.5 w-3.5" /> {t.vocab.printAndExport}
              <ChevronDown className="h-3.5 w-3.5 opacity-75" />
            </button>
            {exportMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  aria-hidden="true"
                  onClick={() => setExportMenuOpen(false)}
                />
                <div
                  ref={exportMenuRef}
                  role="menu"
                  aria-label={t.vocab.printAndExport}
                  onKeyDown={(e) => {
                    const items = Array.from(
                      exportMenuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
                    );
                    if (items.length === 0) return;
                    const idx = items.indexOf(document.activeElement as HTMLElement);
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      items[(idx + 1 + items.length) % items.length]?.focus();
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      items[(idx - 1 + items.length) % items.length]?.focus();
                    } else if (e.key === "Home") {
                      e.preventDefault();
                      items[0]?.focus();
                    } else if (e.key === "End") {
                      e.preventDefault();
                      items[items.length - 1]?.focus();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setExportMenuOpen(false);
                      exportTriggerRef.current?.focus();
                    } else if (e.key === "Tab") {
                      setExportMenuOpen(false);
                    }
                  }}
                  className="vibe-card absolute left-0 z-30 mt-1.5 w-48 overflow-hidden p-1 shadow-xl sm:left-auto sm:right-0"
                >
                  <a
                    role="menuitem"
                    href={`/api/vocab/decks/${deck.id}/export`}
                    onClick={() => setExportMenuOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-vibe-ink transition hover:bg-vibe-muted"
                  >
                    <Download className="h-3.5 w-3.5 text-vibe-sub" /> {t.common.exportCsv}
                  </a>
                  <Link
                    role="menuitem"
                    href={`/vocab/${deck.id}/print`}
                    onClick={() => setExportMenuOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-vibe-ink transition hover:bg-vibe-muted"
                  >
                    <Printer className="h-3.5 w-3.5 text-vibe-sub" /> {t.common.printSheet}
                  </Link>
                  <Link
                    role="menuitem"
                    href={`/vocab/${deck.id}/quiz`}
                    onClick={() => setExportMenuOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-vibe-ink transition hover:bg-vibe-muted"
                  >
                    <FileQuestion className="h-3.5 w-3.5 text-vibe-sub" /> {t.vocab.clozeQuizSheet}
                  </Link>
                </div>
              </>
            )}
          </div>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="vibe-btn-secondary vibe-btn-sm"
              >
                <Upload className="h-3.5 w-3.5" /> {t.vocab.importFlashcards}
              </button>
              <button
                type="button"
                onClick={openDeckSettings}
                className="vibe-btn-secondary vibe-btn-sm"
              >
                <Settings className="h-3.5 w-3.5" /> {t.vocab.deckSettings}
              </button>
            </>
          )}
        </div>
      </div>

      {settingsSavedMsg && <Alert variation="success">{settingsSavedMsg}</Alert>}
      {importMsg && <Alert variation="success">{importMsg}</Alert>}
      {bulkFeedback && (
        <Alert variation="success" isDismissible onDismiss={() => setBulkFeedback(null)}>
          {bulkFeedback}
        </Alert>
      )}
      {cardError && (
        <Alert variation="error" isDismissible onDismiss={() => setCardError(null)}>
          {cardError}
        </Alert>
      )}

      {/* Focused Study Launcher */}
      <Card variation="outlined" padding="0" className="overflow-hidden">
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                style={{ backgroundColor: "var(--vibe-secondary, #0E7490)" }}
              >
                <Brain className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-vibe-ink">{t.vocab.modeLearn}</div>
                <p className="text-xs text-vibe-sub">
                  {t.vocab.modeLearnDesc} · {cards.length}{" "}
                  {pickCountUnit(cards.length, t.vocab.cardSingular, t.vocab.cardsUnit, locale)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hardCount > 0 && (
                <Link
                  href={`/vocab/${deck.id}/study?mode=flashcards&filter=hard&voice=${voice}`}
                  className="vibe-btn-secondary vibe-btn-sm border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/60"
                >
                  <Flame className="h-3.5 w-3.5" /> {t.vocab.hardestWords} ({hardCount})
                </Link>
              )}
              <Link
                href={`/vocab/${deck.id}/study?mode=learn&voice=${voice}`}
                className="vibe-btn-primary vibe-btn-sm"
              >
                {t.vocab.startLearningBtn} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="border-t border-vibe-border pt-3.5">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
              {t.vocab.otherStudyModes}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {[
                {
                  mode: "flashcards",
                  title: t.vocab.modeFlashcards,
                  icon: Layers,
                  color: "var(--vibe-primary, #1D4E89)",
                  meta: `${cards.length}`,
                },
                {
                  mode: "match",
                  title: t.vocab.modeMatch,
                  icon: Grid2x2,
                  color: "#7C3AED",
                  meta: bestMatchMs != null ? `${(bestMatchMs / 1000).toFixed(1)}s` : null,
                },
                {
                  mode: "dictation",
                  title: t.vocab.modeDictation,
                  icon: Headphones,
                  color: "#059669",
                  meta: bestDictationAcc != null ? `${Math.round(bestDictationAcc)}%` : null,
                },
                {
                  mode: "cloze",
                  title: t.vocab.modeCloze,
                  icon: PenLine,
                  color: "#D97706",
                  meta: `${clozeCardCount}`,
                },
                {
                  mode: "shadowing",
                  title: t.vocab.modeShadowing,
                  icon: Mic,
                  color: "#E11D48",
                  meta: null,
                },
                {
                  mode: "audio",
                  title: t.vocab.modeAudioLoop,
                  icon: Radio,
                  color: "#0284C7",
                  meta: null,
                },
              ].map((m) => (
                <Link
                  key={m.mode}
                  href={`/vocab/${deck.id}/study?mode=${m.mode}&voice=${voice}`}
                  className="group flex items-center gap-2 rounded-xl border border-vibe-border bg-vibe-canvas px-2.5 py-2 transition hover:border-[var(--vibe-primary,#1D4E89)] hover:bg-vibe-surface"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: m.color }}
                  >
                    <m.icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold leading-snug text-vibe-ink group-hover:text-vibe-brand">
                      {m.title}
                    </span>
                    {m.meta && (
                      <span className="block font-mono font-tabular text-[10px] font-semibold text-vibe-dim">
                        {m.meta}
                      </span>
                    )}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Add Card Form (Owner / Admin) */}
      {canEdit && (
        <Card variation="outlined" padding="1.25rem">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <Heading level={6} className="text-xs font-bold uppercase tracking-wider text-vibe-sub">
              {t.vocab.quickAddCard}
            </Heading>
            <span className="text-[11px] text-vibe-dim">{t.vocab.autoPosHint}</span>
          </div>
          <form onSubmit={addCard} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="min-w-0 lg:col-span-2">
              <TextField
                label={t.vocab.term}
                required
                placeholder={t.vocab.termPlaceholder}
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                onBlur={() => {
                  const resolved = tryDeduceAddPos(term);
                  void autoFillAddIpa(resolved.term);
                }}
              />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <TextField
                label={t.vocab.partOfSpeech}
                placeholder={t.vocab.posPlaceholder}
                value={pos}
                onChange={(e) => {
                  addPosTouchedRef.current = true;
                  setPos(e.target.value);
                }}
              />
            </div>
            <div className="min-w-0 lg:col-span-1">
              <TextField
                label={t.vocab.ipaUkLabel}
                placeholder="/ˌɒb.səˈles.əns/"
                value={ipa}
                onChange={(e) => setIpa(e.target.value)}
              />
            </div>
            <div className="min-w-0 lg:col-span-1">
              <TextField
                label={t.vocab.ipaUsLabel}
                placeholder="/ˌɑːb.səˈles.əns/"
                value={ipaUs}
                onChange={(e) => setIpaUs(e.target.value)}
              />
            </div>
            <div className="min-w-0 sm:col-span-2 lg:col-span-3">
              <TextField
                label={t.vocab.definition}
                required
                placeholder={t.vocab.definitionPlaceholder}
                value={definition}
                onChange={(e) => setDefinition(e.target.value)}
              />
            </div>
            <div className="min-w-0 sm:col-span-2 lg:col-span-3">
              <TextField
                label={t.vocab.exampleSentence}
                placeholder={t.vocab.examplePlaceholder}
                value={example}
                onChange={(e) => setExample(e.target.value)}
              />
            </div>
            <div className="min-w-0 sm:col-span-2 lg:col-span-5">
              <TextField
                label={t.vocab.exampleTranslation}
                placeholder={t.vocab.exampleTranslationPh}
                value={exampleVi}
                onChange={(e) => setExampleVi(e.target.value)}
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
        <div
          className="vibe-segmented vibe-segmented-md flex-wrap"
          role="tablist"
          aria-label={t.vocab.cardsInDeck}
          onKeyDown={(e) =>
            handleTabListKeyDown(e, ["cards", "progress"] as const, activeTab, setActiveTab)
          }
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "cards"}
            tabIndex={activeTab === "cards" ? 0 : -1}
            onClick={() => setActiveTab("cards")}
            className={`vibe-segmented-btn ${activeTab === "cards" ? "vibe-segmented-btn-active" : ""}`}
          >
            <Layers className="h-3.5 w-3.5" /> {t.vocab.cardsInDeck} ({cards.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "progress"}
            tabIndex={activeTab === "progress" ? 0 : -1}
            onClick={() => setActiveTab("progress")}
            className={`vibe-segmented-btn ${activeTab === "progress" ? "vibe-segmented-btn-active" : ""}`}
          >
            <Users className="h-3.5 w-3.5" /> {t.vocab.studentProgressTab} ({studentProgress.length})
          </button>
        </div>
      )}

      {/* Student Progress View (Teacher / Admin) */}
      {studentProgress && activeTab === "progress" ? (
        <div className="space-y-5">
          <Card variation="outlined" padding="0" className="overflow-hidden">
            <div className="border-b border-vibe-border px-4 py-3.5 sm:px-5 sm:py-4">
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
              <>
                {/* Mobile stacked student metric cards */}
                <div className="divide-y divide-vibe-border md:hidden">
                  {studentProgress.map((row) => {
                    const pct = cards.length > 0 ? Math.round((row.masteredCount / cards.length) * 100) : 0;
                    const studiedPct =
                      cards.length > 0
                        ? Math.min(100, Math.round((row.studiedCount / cards.length) * 100))
                        : 0;
                    return (
                      <div key={row.studentId} className="space-y-2.5 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`/profile/${row.studentId}`}
                            className="flex min-w-0 flex-1 items-center gap-2.5 hover:underline"
                          >
                            <UserAvatar
                              name={row.name}
                              avatarFileId={row.avatarFileId}
                              avatarColor={row.avatarColor}
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold text-vibe-ink">{row.name}</div>
                              <div className="truncate text-[11px] text-vibe-dim">
                                {row.lastStudiedAt
                                  ? formatDateShort(row.lastStudiedAt, locale)
                                  : t.vocab.neverStudied}
                              </div>
                            </div>
                          </Link>
                          <span className="shrink-0 font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                            {pct}%
                          </span>
                        </div>
                        <div
                          className="relative h-1.5 overflow-hidden rounded-full bg-vibe-muted"
                          role="progressbar"
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${row.name} — ${t.vocab.colMastered}`}
                        >
                          {row.studiedCount > 0 && (
                            <div
                              className="absolute inset-y-0 left-0 min-w-[3px] rounded-full bg-sky-500/75 dark:bg-sky-400/75"
                              style={{ width: `${studiedPct}%` }}
                            />
                          )}
                          {row.masteredCount > 0 && (
                            <div
                              className="absolute inset-y-0 left-0 min-w-[3px] rounded-full bg-emerald-600 dark:bg-emerald-500"
                              style={{ width: `${pct}%` }}
                            />
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2 rounded-lg border border-vibe-border bg-vibe-canvas p-2 text-center text-[11px] sm:grid-cols-4">
                          <div>
                            <div className="font-mono font-bold text-vibe-ink">
                              {row.studiedCount}/{cards.length}
                            </div>
                            <div className="text-[10px] text-vibe-dim">{t.vocab.colStudied}</div>
                          </div>
                          <div>
                            <div className="font-mono font-bold text-vibe-ink">
                              {row.masteredCount}/{cards.length}
                            </div>
                            <div className="text-[10px] text-vibe-dim">{t.vocab.colMastered}</div>
                          </div>
                          <div>
                            <div className="font-mono font-bold text-vibe-ink">{row.dueCount}</div>
                            <div className="text-[10px] text-vibe-dim">{t.vocab.colDue}</div>
                          </div>
                          <div>
                            <div className="font-mono font-bold text-vibe-ink">{row.reviews7d}</div>
                            <div className="text-[10px] text-vibe-dim">{t.vocab.colLast7d}</div>
                          </div>
                        </div>
                        {(row.bestMatchMs != null || row.bestDictationAcc != null) && (
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-vibe-sub">
                            {row.bestMatchMs != null && (
                              <span>
                                {t.vocab.colMatchBest}:{" "}
                                <strong className="font-mono text-vibe-ink">
                                  {(row.bestMatchMs / 1000).toFixed(1)}s
                                </strong>
                              </span>
                            )}
                            {row.bestDictationAcc != null && (
                              <span>
                                {t.vocab.colDictationBest}:{" "}
                                <strong className="font-mono text-vibe-ink">
                                  {Math.round(row.bestDictationAcc)}%
                                </strong>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <Table highlightOnHover variation="striped" className="min-w-[660px]">
                    <TableHead>
                      <TableRow>
                        <TableCell as="th" className="whitespace-nowrap">{t.vocab.colStudent}</TableCell>
                        <TableCell as="th" className="whitespace-nowrap">{t.vocab.colMastered}</TableCell>
                        <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colDue}</TableCell>
                        <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colLast7d}</TableCell>
                        <TableCell as="th" className="whitespace-nowrap">{t.vocab.colLastStudied}</TableCell>
                        <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colMatchBest}</TableCell>
                        <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colDictationBest}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {studentProgress.map((row) => {
                        const pct = cards.length > 0 ? Math.round((row.masteredCount / cards.length) * 100) : 0;
                        const studiedPct =
                          cards.length > 0
                            ? Math.min(100, Math.round((row.studiedCount / cards.length) * 100))
                            : 0;
                        return (
                          <TableRow key={row.studentId}>
                            <TableCell>
                              <Link
                                href={`/profile/${row.studentId}`}
                                className="flex items-center gap-2.5 hover:underline"
                              >
                                <UserAvatar
                                  name={row.name}
                                  avatarFileId={row.avatarFileId}
                                  avatarColor={row.avatarColor}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-semibold">{row.name}</div>
                                  <div className="truncate text-[11px] text-vibe-dim">{row.email}</div>
                                </div>
                              </Link>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className="relative h-2 w-24 overflow-hidden rounded-full bg-vibe-muted"
                                  role="progressbar"
                                  aria-valuenow={pct}
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-label={`${row.name} — ${t.vocab.colMastered}`}
                                >
                                  {row.studiedCount > 0 && (
                                    <div
                                      className="absolute inset-y-0 left-0 min-w-[3px] rounded-full bg-sky-500/75 dark:bg-sky-400/75"
                                      style={{ width: `${studiedPct}%` }}
                                    />
                                  )}
                                  {row.masteredCount > 0 && (
                                    <div
                                      className="absolute inset-y-0 left-0 min-w-[3px] rounded-full bg-emerald-600 dark:bg-emerald-500"
                                      style={{ width: `${pct}%` }}
                                    />
                                  )}
                                </div>
                                <div className="leading-tight">
                                  <div className="whitespace-nowrap font-mono font-tabular text-xs font-bold text-vibe-ink">
                                    {row.masteredCount}/{cards.length} ({pct}%)
                                  </div>
                                  <div className="whitespace-nowrap font-tabular text-[11px] text-vibe-dim">
                                    {t.vocab.studiedCountLabel.replace("{count}", String(row.studiedCount))}
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-center font-mono font-tabular text-xs">{row.dueCount}</TableCell>
                            <TableCell className="whitespace-nowrap text-center font-mono font-tabular text-xs">{row.reviews7d}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs text-vibe-sub">
                              {row.lastStudiedAt ? formatDateShort(row.lastStudiedAt, locale) : t.vocab.neverStudied}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-center font-mono font-tabular text-xs">
                              {row.bestMatchMs != null ? `${(row.bestMatchMs / 1000).toFixed(1)}s` : "—"}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-center font-mono font-tabular text-xs">
                              {row.bestDictationAcc != null ? `${Math.round(row.bestDictationAcc)}%` : "—"}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </Card>

          <Card variation="outlined" padding="0" className="overflow-hidden">
            <div className="border-b border-vibe-border px-4 py-3.5 sm:px-5 sm:py-4">
              <Heading level={5} className="font-bold">
                {t.vocab.mostMissedWords}
              </Heading>
              <p className="mt-0.5 text-xs text-vibe-sub">{t.vocab.mostMissedWordsSub}</p>
            </div>
            {mostMissedWords.length === 0 ? (
              <div className="p-6 text-center text-sm text-vibe-sub">{t.vocab.noMissedWords}</div>
            ) : (
              <>
                {/* Mobile list */}
                <div className="divide-y divide-vibe-border px-4 sm:hidden">
                  {mostMissedWords.map((w) => (
                    <div key={w.cardId} className="space-y-1.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-baseline gap-1.5">
                          <span className="truncate text-sm font-bold text-vibe-ink">{w.term}</span>
                          {w.partOfSpeech && (
                            <span className="shrink-0 text-[11px] text-vibe-dim">
                              ({w.partOfSpeech})
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono font-tabular text-xs font-bold text-vibe-ink">
                          {w.missRatePct}%{" "}
                          <span className="font-normal text-vibe-dim">
                            ({w.missedCount}/{w.totalReviews})
                          </span>
                        </span>
                      </div>
                      <div
                        className="h-1.5 overflow-hidden rounded-full bg-vibe-muted"
                        role="progressbar"
                        aria-valuenow={w.missRatePct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${w.term} — ${t.vocab.colMissRate}`}
                      >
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
                    </div>
                  ))}
                </div>

                {/* Desktop table */}
                <div className="hidden overflow-x-auto sm:block">
                  <Table highlightOnHover variation="striped" className="min-w-[460px]">
                    <TableHead>
                      <TableRow>
                        <TableCell as="th" className="whitespace-nowrap">{t.vocab.term}</TableCell>
                        <TableCell as="th" className="whitespace-nowrap">{t.vocab.partOfSpeech}</TableCell>
                        <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colMissed}</TableCell>
                        <TableCell as="th" className="whitespace-nowrap">{t.vocab.colMissRate}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {mostMissedWords.map((w) => (
                        <TableRow key={w.cardId}>
                          <TableCell className="text-sm font-bold text-vibe-ink">{w.term}</TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-vibe-sub">{w.partOfSpeech ?? "—"}</TableCell>
                          <TableCell className="whitespace-nowrap text-center font-mono font-tabular text-xs text-vibe-sub">
                            {w.missedCount}/{w.totalReviews}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <div
                                className="h-1.5 w-20 overflow-hidden rounded-full bg-vibe-muted"
                                role="progressbar"
                                aria-valuenow={w.missRatePct}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`${w.term} — ${t.vocab.colMissRate}`}
                              >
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
                              <span className="font-mono font-tabular text-xs font-bold text-vibe-ink">{w.missRatePct}%</span>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </Card>
        </div>
      ) : (
      <>
      {/* Card List */}
      <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Heading level={5} className="font-bold">
                    {t.vocab.cardsInDeck} ({cards.length})
                  </Heading>
                  {cards.length > 0 && (canEdit || editableDecks.length > 0) && (
                    <button
                      type="button"
                      aria-pressed={selectMode}
                      onClick={() => {
                        setSelectMode((v) => {
                          if (v) setSelectedIds(new Set());
                          return !v;
                        });
                      }}
                      className={selectMode ? "vibe-pill vibe-pill-active" : "vibe-pill"}
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      <span>{selectMode ? t.vocab.doneSelecting : t.vocab.selectCards}</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap gap-1.5">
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
                        aria-pressed={cardFilter === f.key}
                        onClick={() => setCardFilter(f.key)}
                        className={cardFilter === f.key ? "vibe-pill vibe-pill-active" : "vibe-pill"}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative min-w-0 w-full sm:w-48">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vibe-dim" />
                    <input
                      type="text"
                      enterKeyHint="search"
                      aria-label={t.vocab.searchCards}
                      placeholder={t.vocab.searchCards}
                      value={cardSearch}
                      onChange={(e) => setCardSearch(e.target.value)}
                      className="vibe-input vibe-input-sm pl-9"
                    />
                  </div>
                </div>
              </div>

              {/* Bulk Action Toolbar */}
              {selectMode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-teal/35 bg-vibe-teal/8 px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (allFilteredSelected) {
                          setSelectedIds(new Set());
                        } else {
                          setSelectedIds(new Set(filteredCards.map((c) => c.id)));
                        }
                      }}
                      className="vibe-link text-xs"
                    >
                      {allFilteredSelected ? t.vocab.deselectAll : t.vocab.selectAll}
                    </button>
                    <span className="font-tabular font-semibold text-vibe-ink">
                      {selectedIds.size} {t.vocab.selectedCount}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={selectedIds.size === 0 || bulkBusy}
                      onClick={() => {
                        if (!targetDeckId && editableDecks[0]) setTargetDeckId(editableDecks[0].id);
                        setBulkModalMode("copy");
                      }}
                      className="vibe-btn-secondary vibe-btn-sm"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{t.vocab.copyToDeck}</span>
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          disabled={selectedIds.size === 0 || bulkBusy}
                          onClick={() => {
                            if (!targetDeckId && editableDecks[0]) setTargetDeckId(editableDecks[0].id);
                            setBulkModalMode("move");
                          }}
                          className="vibe-btn-secondary vibe-btn-sm"
                        >
                          <FolderInput className="h-3.5 w-3.5" />
                          <span>{t.vocab.moveToDeck}</span>
                        </button>
                        <button
                          type="button"
                          disabled={selectedIds.size === 0 || bulkBusy}
                          onClick={() => setConfirmBulkDeleteOpen(true)}
                          className="vibe-btn-danger vibe-btn-sm"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{t.vocab.deleteSelected}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {filteredCards.map((c) => {
                const displayedIpa = getDisplayIpa(c, voice);
                const termAudioKey = `${c.id}:term`;
                const exampleAudioKey = `${c.id}:example`;
                const isSelected = selectedIds.has(c.id);
                return (
                  <Card
                    key={c.id}
                    variation="outlined"
                    padding="1.25rem"
                    style={{ contentVisibility: "auto", containIntrinsicSize: "auto 120px" }}
                    className={
                      selectMode && isSelected
                        ? "vibe-cv-item ring-2 ring-vibe-teal/60"
                        : "vibe-cv-item"
                    }
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        {selectMode && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleCardSelected(c.id)}
                            aria-label={`${t.vocab.selectCardAria}: ${c.term}`}
                            className="mt-1.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-[var(--vibe-secondary,#0E7490)]"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => playCardAudio(termAudioKey, c.term, false)}
                                aria-busy={
                                  audioKey === termAudioKey &&
                                  audioSpeed === "normal" &&
                                  audioState === "buffering"
                                }
                                className={`vibe-icon-btn vibe-icon-btn-sm ${
                                  audioKey === termAudioKey &&
                                  audioSpeed === "normal" &&
                                  audioState !== "idle"
                                    ? "border-vibe-teal bg-vibe-teal text-white"
                                    : "text-vibe-brand"
                                }`}
                                aria-label={`${t.vocab.listen}: ${c.term} (${voice === "gb" ? "UK" : "US"})`}
                                title={`${t.vocab.listen} (${voice === "gb" ? "UK" : "US"})`}
                              >
                                {audioKey === termAudioKey &&
                                audioSpeed === "normal" &&
                                audioState === "buffering" ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : audioKey === termAudioKey &&
                                  audioSpeed === "normal" &&
                                  audioState === "playing" ? (
                                  <AudioLines className="h-3.5 w-3.5 animate-pulse" />
                                ) : (
                                  <Volume2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => playCardAudio(termAudioKey, c.term, true)}
                                aria-busy={
                                  audioKey === termAudioKey &&
                                  audioSpeed === "slow" &&
                                  audioState === "buffering"
                                }
                                className={`vibe-icon-btn vibe-icon-btn-sm ${
                                  audioKey === termAudioKey &&
                                  audioSpeed === "slow" &&
                                  audioState !== "idle"
                                    ? "border-vibe-teal bg-vibe-teal text-white"
                                    : ""
                                }`}
                                aria-label={`${t.vocab.listenSlow}: ${c.term}`}
                                title={t.vocab.listenSlow}
                              >
                                {audioKey === termAudioKey &&
                                audioSpeed === "slow" &&
                                audioState === "buffering" ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : audioKey === termAudioKey &&
                                  audioSpeed === "slow" &&
                                  audioState === "playing" ? (
                                  <AudioLines className="h-3.5 w-3.5 animate-pulse" />
                                ) : (
                                  <Turtle className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                            <span className="break-words text-base font-extrabold text-vibe-ink">
                              {c.term}
                            </span>
                            {c.partOfSpeech && (
                              <span className="rounded-md bg-vibe-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-vibe-sub">
                                {c.partOfSpeech}
                              </span>
                            )}
                            {displayedIpa.value && (
                              <span className="inline-flex items-center gap-1 font-mono text-xs text-vibe-dim">
                                <span className="rounded bg-vibe-teal/12 px-1 py-0.5 text-[9px] font-extrabold text-vibe-secondary">
                                  {displayedIpa.variant}
                                </span>
                                {displayedIpa.value}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-sm leading-relaxed text-vibe-ink">{c.definition}</p>
                          {(c.exampleSentence || c.exampleTranslation) && (
                            <div className="mt-2 flex flex-wrap items-start justify-between gap-2 border-l-2 border-vibe-border pl-2.5 text-xs leading-relaxed">
                              <div className="min-w-0 flex-1 space-y-0.5">
                                {c.exampleSentence && (
                                  <p className="text-vibe-sub">&ldquo;{c.exampleSentence}&rdquo;</p>
                                )}
                                {c.exampleTranslation && (
                                  <p className="text-vibe-dim">{c.exampleTranslation}</p>
                                )}
                              </div>
                              {c.exampleSentence && (
                                <div className="inline-flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      playCardAudio(exampleAudioKey, c.exampleSentence!, false)
                                    }
                                    aria-busy={
                                      audioKey === exampleAudioKey &&
                                      audioSpeed === "normal" &&
                                      audioState === "buffering"
                                    }
                                    aria-label={t.vocab.listenExample}
                                    title={t.vocab.listenExample}
                                    className={`vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost ${
                                      audioKey === exampleAudioKey &&
                                      audioSpeed === "normal" &&
                                      audioState !== "idle"
                                        ? "bg-vibe-teal text-white"
                                        : ""
                                    }`}
                                  >
                                    {audioKey === exampleAudioKey &&
                                    audioSpeed === "normal" &&
                                    audioState === "buffering" ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : audioKey === exampleAudioKey &&
                                      audioSpeed === "normal" &&
                                      audioState === "playing" ? (
                                      <AudioLines className="h-3.5 w-3.5 animate-pulse" />
                                    ) : (
                                      <Volume2 className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      playCardAudio(exampleAudioKey, c.exampleSentence!, true)
                                    }
                                    aria-busy={
                                      audioKey === exampleAudioKey &&
                                      audioSpeed === "slow" &&
                                      audioState === "buffering"
                                    }
                                    aria-label={t.vocab.listenSlow}
                                    title={t.vocab.listenSlow}
                                    className={`vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost ${
                                      audioKey === exampleAudioKey &&
                                      audioSpeed === "slow" &&
                                      audioState !== "idle"
                                        ? "bg-vibe-teal text-white"
                                        : ""
                                    }`}
                                  >
                                    {audioKey === exampleAudioKey &&
                                    audioSpeed === "slow" &&
                                    audioState === "buffering" ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : audioKey === exampleAudioKey &&
                                      audioSpeed === "slow" &&
                                      audioState === "playing" ? (
                                      <AudioLines className="h-3.5 w-3.5 animate-pulse" />
                                    ) : (
                                      <Turtle className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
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
                              className="vibe-icon-btn vibe-icon-btn-sm"
                              aria-label={`${t.common.edit}: ${c.term}`}
                              title={t.common.edit}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteCardTarget({ id: c.id, term: c.term })}
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                              aria-label={`${t.common.delete}: ${c.term}`}
                              title={t.common.delete}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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

      {/* Import Flashcards Modal */}
      {importOpen && (
        <FlashcardImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          mode="existing-deck"
          deckId={deck.id}
          existingTerms={cards.map((c) => c.term)}
          onSuccess={(res) => refreshCardsAfterImport(res.imported)}
        />
      )}

      {/* Bulk Delete Confirmation Modal */}
      <ConfirmDialog
        open={confirmBulkDeleteOpen}
        onClose={() => !bulkBusy && setConfirmBulkDeleteOpen(false)}
        onConfirm={async () => {
          setConfirmBulkDeleteOpen(false);
          await runBulkAction("delete");
        }}
        title={t.vocab.deleteSelected}
        subtitle={`${selectedIds.size} ${t.vocab.selectedCount}`}
        body={t.vocab.confirmBulkDelete}
        confirmLabel={t.vocab.deleteSelected}
        destructive
        busy={bulkBusy}
      />

      {/* Bulk Copy / Move Destination Modal */}
      <ModalDialog
        open={bulkModalMode !== null}
        onClose={() => setBulkModalMode(null)}
        title={bulkModalMode === "move" ? t.vocab.moveToDeck : t.vocab.copyToDeck}
        subtitle={`${selectedIds.size} ${t.vocab.selectedCount}`}
      >
        <div className="space-y-4">
          {editableDecks.length === 0 ? (
            <p className="text-sm text-vibe-sub">{t.vocab.noOtherDecks}</p>
          ) : (
            <SelectField
              label={t.vocab.chooseTargetDeck}
              value={targetDeckId}
              onChange={(e) => setTargetDeckId(e.target.value)}
            >
              {editableDecks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </SelectField>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
            <Button type="button" onClick={() => setBulkModalMode(null)}>{t.common.cancel}</Button>
            {editableDecks.length > 0 && bulkModalMode && (
              <Button
                type="button"
                variation="primary"
                isLoading={bulkBusy}
                onClick={() => runBulkAction(bulkModalMode, targetDeckId)}
              >
                {bulkModalMode === "move" ? t.vocab.moveToDeck : t.vocab.copyToDeck}
              </Button>
            )}
          </div>
        </div>
      </ModalDialog>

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
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <TextField
                  label={t.vocab.term}
                  required
                  value={editTerm}
                  onChange={(e) => setEditTerm(e.target.value)}
                  onBlur={() => {
                    const resolved = tryDeduceEditPos(editTerm);
                    void autoFillEditIpa(resolved.term);
                  }}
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
            <TextField
              label={t.vocab.exampleTranslation}
              placeholder={t.vocab.exampleTranslationPh}
              value={editExampleVi}
              onChange={(e) => setEditExampleVi(e.target.value)}
            />
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <TextField label={t.vocab.ipaUkLabel} value={editIpa} onChange={(e) => setEditIpa(e.target.value)} />
              </div>
              <div className="min-w-0">
                <TextField label={t.vocab.ipaUsLabel} value={editIpaUs} onChange={(e) => setEditIpaUs(e.target.value)} />
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" onClick={() => setEditingCard(null)}>{t.common.cancel}</Button>
              <Button type="submit" variation="primary" isLoading={editBusy}>
                {t.vocab.saveChanges}
              </Button>
            </div>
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
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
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
                  inputMode="numeric"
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
              <AudienceSelector
                scope={normalizeAudienceScope(settingsVisibility)}
                classroomId={settingsClassroomId}
                studentId={settingsTargetStudentId}
                classrooms={classrooms}
                students={directStudents}
                onScopeChange={(next) =>
                  setSettingsVisibility(
                    (next === "ALL" ? "PUBLIC_TEMPLATE" : next) as DeckVisibility,
                  )
                }
                onClassroomChange={setSettingsClassroomId}
                onStudentChange={setSettingsTargetStudentId}
              />
            )}

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="vibe-btn-danger"
              >
                <Trash2 className="h-4 w-4" /> {t.vocab.deleteDeck}
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="vibe-btn-secondary"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={settingsBusy}
                  className="vibe-btn-primary"
                >
                  {t.vocab.saveChanges}
                </button>
              </div>
            </div>
          </Flex>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => !deleteBusy && setConfirmDelete(false)}
        onConfirm={handleDeleteDeck}
        title={t.vocab.deleteDeckConfirmTitle}
        subtitle={deckMeta.title}
        body={t.vocab.deleteDeckConfirmBody}
        confirmLabel={t.vocab.confirmDeleteDeck}
        destructive
        busy={deleteBusy}
      />

      <ConfirmDialog
        open={Boolean(deleteCardTarget)}
        onClose={() => !deletingCard && setDeleteCardTarget(null)}
        onConfirm={confirmDeleteSingleCard}
        title={t.vocab.deleteCardConfirmTitle}
        subtitle={deleteCardTarget?.term ?? ""}
        body={t.vocab.deleteCardConfirmBody}
        confirmLabel={t.common.delete}
        destructive
        busy={deletingCard}
      />
    </div>
  );
}

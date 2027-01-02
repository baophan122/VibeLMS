"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Alert, TextAreaField, TextField } from "@aws-amplify/ui-react";
import {
  ModalDialog,
  isTopOverlayLayer,
  popOverlayLayer,
  pushOverlayLayer,
} from "@/components/ui";
import { AudienceSelector } from "@/components/ui/AudienceSelector";
import { normalizeAudienceScope } from "@/lib/auth/audience-types";
import type { DeckVisibility } from "@/lib/vocab/deck-access";
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { DEFAULT_GENERAL_LABELS } from "@/lib/i18n/auto-content";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import {
  detectImportFormat,
  parseCustomFlashcards,
  parseFlashcardsImport,
  type DetectedImportFormat,
  type ImportColumnKey,
} from "@/lib/vocab/importer";

export type ColumnSepChoice = "tab" | "comma" | "pipe" | "custom";
export type CardSepChoice = "newline" | "semicolon" | "custom";

type OptionalColumnKey = Exclude<ImportColumnKey, "term" | "definition">;

const SAMPLE_ROWS: Array<{
  term: string;
  definition: string;
  exampleSentence: string;
  exampleTranslation: string;
  partOfSpeech: string;
  ipa: string;
  ipaUs: string;
}> = [
  {
    term: "wood (noun)",
    definition: "Hard fibrous material from trees",
    exampleSentence: "The table is made of solid wood.",
    exampleTranslation: "Chiếc bàn được làm từ gỗ nguyên khối.",
    partOfSpeech: "noun",
    ipa: "/wʊd/",
    ipaUs: "/wʊd/",
  },
  {
    term: "mitigate (verb)",
    definition: "To make something less severe or painful",
    exampleSentence: "Green roofs help mitigate urban heat.",
    exampleTranslation: "Mái nhà xanh giúp giảm bớt sức nóng đô thị.",
    partOfSpeech: "verb",
    ipa: "/ˈmɪt.ɪ.ɡeɪt/",
    ipaUs: "/ˈmɪt̬.ə.ɡeɪt/",
  },
  {
    term: "resilient (adj)",
    definition: "Able to recover quickly from difficulties",
    exampleSentence: "Cities need resilient infrastructure.",
    exampleTranslation: "Các thành phố cần cơ sở hạ tầng bền vững.",
    partOfSpeech: "adjective",
    ipa: "/rɪˈzɪl.jənt/",
    ipaUs: "/rɪˈzɪl.jənt/",
  },
];

function SegmentedPill({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`vibe-segmented-btn ${active ? "vibe-segmented-btn-active" : ""}`}
    >
      {label}
    </button>
  );
}

export function FlashcardImportModal({
  open,
  onClose,
  mode,
  deckId,
  existingTerms = [],
  role,
  defaultNewCardsPerDay = 15,
  classrooms = [],
  directStudents = [],
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  mode: "existing-deck" | "new-deck";
  deckId?: string;
  existingTerms?: string[];
  role?: "ADMIN" | "TEACHER" | "STUDENT";
  defaultNewCardsPerDay?: number;
  classrooms?: Array<{ id: string; title: string; isIeltsClass?: boolean }>;
  directStudents?: Array<{ id: string; name: string; email: string }>;
  onSuccess: (result: { imported: number; deckId?: string }) => void;
}) {
  const { t, locale } = useLocale();
  const [inputMode, setInputMode] = useState<"paste" | "json">("paste");
  const [fileStructuredFormat, setFileStructuredFormat] = useState<"csv" | "tsv" | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [showMoreCols, setShowMoreCols] = useState(false);
  const [showErrorDetails, setShowErrorDetails] = useState(false);
  const moreColsRef = useRef<HTMLDivElement | null>(null);

  // Single clean column delimiter + card delimiter
  const [colSepChoice, setColSepChoice] = useState<ColumnSepChoice>("tab");
  const [customColSep, setCustomColSep] = useState("-");
  const [cardChoice, setCardChoice] = useState<CardSepChoice>("newline");
  const [customCardSep, setCustomCardSep] = useState("\\n\\n");

  // On-demand configurable column list
  const [columns, setColumns] = useState<ImportColumnKey[]>(["term", "definition"]);
  const [autoDetectPos, setAutoDetectPos] = useState(true);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [excludedIndices, setExcludedIndices] = useState<Set<number>>(() => new Set());
  const [detectedSuggestion, setDetectedSuggestion] = useState<DetectedImportFormat | null>(null);

  const [rawText, setRawText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New-deck metadata when mode === "new-deck"
  const [deckTitle, setDeckTitle] = useState("");
  const [deckDescription, setDeckDescription] = useState("");
  const [deckTopicTag, setDeckTopicTag] = useState(() => DEFAULT_GENERAL_LABELS[locale]);
  const [deckLevelLabel, setDeckLevelLabel] = useState(() => DEFAULT_GENERAL_LABELS[locale]);
  const [deckNewCardsPerDay, setDeckNewCardsPerDay] = useState(() =>
    String(defaultNewCardsPerDay),
  );
  const [visibility, setVisibility] = useState<DeckVisibility>(
    role === "STUDENT" ? "PRIVATE" : classrooms.length > 0 ? "CLASSROOM" : "PUBLIC_TEMPLATE",
  );
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id ?? "");
  const [targetStudentId, setTargetStudentId] = useState(directStudents[0]?.id ?? "");

  const moreColsOverlayId = useId();

  useEffect(() => {
    if (!open) {
      setError(null);
      setShowMoreCols(false);
    }
  }, [open]);

  useEffect(() => {
    if (!showMoreCols) return;
    pushOverlayLayer(moreColsOverlayId, { lockScroll: false });
    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(moreColsOverlayId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setShowMoreCols(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popOverlayLayer(moreColsOverlayId);
    };
  }, [showMoreCols, moreColsOverlayId]);

  useEffect(() => {
    if (!showMoreCols) return;
    const onDown = (e: MouseEvent) => {
      if (moreColsRef.current && !moreColsRef.current.contains(e.target as Node)) {
        setShowMoreCols(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showMoreCols]);

  const effectiveColSep =
    colSepChoice === "tab"
      ? "\t"
      : colSepChoice === "comma"
        ? ","
        : colSepChoice === "pipe"
          ? "|"
          : customColSep;
  const effectiveCardSep =
    cardChoice === "newline" ? "\n" : cardChoice === "semicolon" ? ";" : customCardSep;

  const parsed = useMemo(() => {
    if (!rawText.trim()) return { cards: [], errors: [] };
    if (inputMode === "json") {
      return parseFlashcardsImport(rawText, "json", { autoDetectPos, locale });
    }
    if (fileStructuredFormat) {
      return parseFlashcardsImport(rawText, fileStructuredFormat, { autoDetectPos, locale });
    }
    return parseCustomFlashcards(rawText, {
      termSep: effectiveColSep,
      cardSep: effectiveCardSep,
      columns,
      autoDetectPos,
      locale,
    });
  }, [
    rawText,
    inputMode,
    fileStructuredFormat,
    effectiveColSep,
    effectiveCardSep,
    columns,
    autoDetectPos,
    locale,
  ]);

  // Duplicate analysis (existing deck terms + duplicates within same import batch)
  const existingTermSet = useMemo(
    () => new Set(existingTerms.map((s) => s.trim().toLowerCase()).filter(Boolean)),
    [existingTerms],
  );

  const annotatedCards = useMemo(() => {
    const seen = new Set<string>();
    return parsed.cards.map((card, index) => {
      const norm = card.term.trim().toLowerCase();
      let dupKind: "existing" | "batch" | null = null;
      if (existingTermSet.has(norm)) {
        dupKind = "existing";
      } else if (seen.has(norm)) {
        dupKind = "batch";
      }
      seen.add(norm);
      const isExcluded = excludedIndices.has(index);
      const isSkippedByDup = skipDuplicates && dupKind !== null;
      return {
        card,
        index,
        dupKind,
        isExcluded,
        willImport: !isExcluded && !isSkippedByDup,
      };
    });
  }, [parsed.cards, existingTermSet, excludedIndices, skipDuplicates]);

  const duplicateCount = useMemo(
    () => annotatedCards.filter((row) => row.dupKind !== null).length,
    [annotatedCards],
  );

  const finalCards = useMemo(
    () => annotatedCards.filter((row) => row.willImport).map((row) => row.card),
    [annotatedCards],
  );

  const colSepGlyph =
    colSepChoice === "tab"
      ? t.vocab.tab
      : colSepChoice === "comma"
        ? ","
        : colSepChoice === "pipe"
          ? "|"
          : customColSep || "-";

  const sampleJoiner =
    colSepChoice === "tab"
      ? "\t"
      : colSepChoice === "comma"
        ? ", "
        : colSepChoice === "pipe"
          ? " | "
          : ` ${customColSep || "-"} `;

  const colLabels: Record<ImportColumnKey, string> = useMemo(
    () => ({
      term: t.vocab.term,
      definition: t.vocab.definition,
      exampleSentence: t.vocab.exampleLabel,
      exampleTranslation: t.vocab.exampleTranslation,
      partOfSpeech: t.vocab.partOfSpeech,
      ipa: t.vocab.ipaUkLabel,
      ipaUs: t.vocab.ipaUsLabel,
    }),
    [
      t.vocab.term,
      t.vocab.definition,
      t.vocab.exampleLabel,
      t.vocab.exampleTranslation,
      t.vocab.partOfSpeech,
      t.vocab.ipaUkLabel,
      t.vocab.ipaUsLabel,
    ],
  );

  function resetRowOverrides() {
    setExcludedIndices(new Set());
  }

  function addColumn(key: OptionalColumnKey) {
    setFileStructuredFormat(null);
    setDetectedSuggestion(null);
    resetRowOverrides();
    setColumns((prev) => (prev.includes(key) ? prev : [...prev, key]));
  }

  function removeColumn(key: OptionalColumnKey) {
    setFileStructuredFormat(null);
    setDetectedSuggestion(null);
    resetRowOverrides();
    setColumns((prev) => prev.filter((k) => k !== key));
  }

  function moveColumn(index: number, delta: -1 | 1) {
    setFileStructuredFormat(null);
    setDetectedSuggestion(null);
    resetRowOverrides();
    setColumns((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function applyDetectedSuggestion(suggestion: DetectedImportFormat) {
    setFileStructuredFormat(null);
    setColSepChoice(suggestion.sepChoice);
    setCardChoice("newline");
    setColumns(suggestion.columns);
    setDetectedSuggestion(null);
    resetRowOverrides();
  }

  const placeholderText = useMemo(() => {
    if (inputMode === "json") {
      return '[{"term":"wood (noun)","definition":"Gỗ","exampleSentence":"Wood is good.","exampleTranslation":"Gỗ rất tốt."}]';
    }
    const sample = SAMPLE_ROWS[0];
    const hasPosCol = columns.includes("partOfSpeech");
    return columns
      .map((key) => {
        if (key === "term") return autoDetectPos && !hasPosCol ? sample.term : "wood";
        return sample[key];
      })
      .join(sampleJoiner);
  }, [inputMode, columns, autoDetectPos, sampleJoiner]);

  function fillSample() {
    setError(null);
    setFileStructuredFormat(null);
    setDetectedSuggestion(null);
    resetRowOverrides();
    if (inputMode === "json") {
      setRawText(JSON.stringify(SAMPLE_ROWS, null, 2));
      return;
    }
    const hasPosCol = columns.includes("partOfSpeech");
    const rowSep =
      cardChoice === "newline" ? "\n" : cardChoice === "semicolon" ? ";\n" : "\n\n";
    const lines = SAMPLE_ROWS.map((row) =>
      columns
        .map((key) =>
          key === "term" && (!autoDetectPos || hasPosCol)
            ? row.term.replace(/\s*\([^)]*\)$/, "")
            : row[key],
        )
        .join(sampleJoiner),
    );
    setRawText(lines.join(rowSep));
  }

  const needsClassroom =
    mode === "new-deck" && role !== "STUDENT" && visibility === "CLASSROOM";
  const needsStudent =
    mode === "new-deck" && role !== "STUDENT" && visibility === "DIRECT_STUDENT";
  const hasValidAudience =
    (!needsClassroom || Boolean(classroomId)) &&
    (!needsStudent || Boolean(targetStudentId));

  const canImport =
    finalCards.length > 0 &&
    !busy &&
    (mode === "existing-deck" || (deckTitle.trim().length >= 2 && hasValidAudience));

  async function handleFilePick(file: File | undefined) {
    if (!file) return;
    try {
      const text = (await file.text()).replace(/^\uFEFF/, "");
      setRawText(text);
      setError(null);
      setDetectedSuggestion(null);
      resetRowOverrides();
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith(".json")) {
        setInputMode("json");
        setFileStructuredFormat(null);
        return;
      }
      setInputMode("paste");
      setCardChoice("newline");
      const isCsv = lowerName.endsWith(".csv");
      setColSepChoice(isCsv ? "comma" : "tab");
      const detected = detectImportFormat(text);
      if (detected && detected.hasHeader) {
        setFileStructuredFormat(null);
        setColSepChoice(detected.sepChoice);
        setColumns(detected.columns);
        return;
      }
      const firstLine = text.replace(/\r\n/g, "\n").split("\n")[0]?.toLowerCase() ?? "";
      if (firstLine.includes("ipa") || firstLine.includes("partofspeech")) {
        setFileStructuredFormat(isCsv ? "csv" : "tsv");
        return;
      }
      setFileStructuredFormat(null);
      if (detected) {
        setColSepChoice(detected.sepChoice);
        setColumns(detected.columns);
      } else {
        setColumns(["term", "definition"]);
      }
    } catch {
      setError(t.vocab.fileReadError);
    }
  }

  async function handleImport() {
    if (!canImport) return;
    setError(null);
    setBusy(true);
    try {
      const endpoint =
        mode === "new-deck"
          ? "/api/vocab/decks/import"
          : `/api/vocab/decks/${deckId}/cards`;

      // If the user excluded individual cards or skipped duplicates, send the exact curated list
      // so the imported deck matches the live preview 1-to-1.
      const hasClientFiltering =
        excludedIndices.size > 0 || (skipDuplicates && duplicateCount > 0);
      const effectiveFormat = hasClientFiltering
        ? "json"
        : inputMode === "json"
          ? "json"
          : fileStructuredFormat ?? "custom";

      const basePayload = hasClientFiltering
        ? {
            format: "json" as const,
            content: JSON.stringify(finalCards),
            autoDetectPos: false,
          }
        : effectiveFormat === "custom"
          ? {
              format: "custom" as const,
              content: rawText,
              termSep: effectiveColSep,
              cardSep: effectiveCardSep,
              columns,
              autoDetectPos,
            }
          : {
              format: effectiveFormat,
              content: rawText,
              autoDetectPos,
            };

      const parsedPace = Number.parseInt(deckNewCardsPerDay, 10);
      const body =
        mode === "new-deck"
          ? {
              title: deckTitle.trim(),
              description: deckDescription.trim(),
              topicTag: deckTopicTag.trim() || DEFAULT_GENERAL_LABELS[locale],
              levelLabel: deckLevelLabel.trim() || DEFAULT_GENERAL_LABELS[locale],
              newCardsPerDay:
                Number.isFinite(parsedPace) && parsedPace >= 1
                  ? Math.min(200, parsedPace)
                  : defaultNewCardsPerDay,
              visibility: role === "STUDENT" ? "PRIVATE" : visibility,
              classroomId: visibility === "CLASSROOM" && classroomId ? classroomId : null,
              targetStudentId:
                visibility === "DIRECT_STUDENT" && targetStudentId ? targetStudentId : null,
              ...basePayload,
            }
          : basePayload;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data?.error === "string" ? data.error : t.vocab.importFailedError);
        return;
      }
      setRawText("");
      setDeckTitle("");
      setDeckDescription("");
      setDeckTopicTag(DEFAULT_GENERAL_LABELS[locale]);
      setDeckLevelLabel(DEFAULT_GENERAL_LABELS[locale]);
      setDeckNewCardsPerDay(String(defaultNewCardsPerDay));
      setFileStructuredFormat(null);
      setDetectedSuggestion(null);
      resetRowOverrides();
      onSuccess({
        imported: typeof data?.imported === "number" ? data.imported : finalCards.length,
        deckId: typeof data?.deck?.id === "string" ? data.deck.id : undefined,
      });
    } catch {
      setError(t.vocab.importNetworkError);
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  const primaryOptionalToAdd = (
    ["exampleSentence", "exampleTranslation"] as const
  ).filter((k) => !columns.includes(k));

  const extraOptionalToAdd = (["partOfSpeech", "ipa", "ipaUs"] as const).filter(
    (k) => !columns.includes(k),
  );

  const detectedLabel = detectedSuggestion
    ? detectedSuggestion.sepChoice === "tab"
      ? t.vocab.tab
      : detectedSuggestion.sepChoice === "comma"
        ? t.vocab.comma
        : "|"
    : "";

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={mode === "new-deck" ? t.vocab.importModalTitleDeck : t.vocab.importModalTitle}
      subtitle={t.vocab.importModalSubtitle}
      size="xl"
    >
      <div className="space-y-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            aria-pressed={showGuide}
            aria-expanded={showGuide}
            aria-label={t.vocab.importGuideToggle}
            title={t.vocab.importGuideToggle}
            className={showGuide ? "vibe-pill vibe-pill-active" : "vibe-pill"}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.vocab.importGuideToggle}</span>
            {showGuide ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4">
          {/* Collapsible 3-step Import Guide */}
          {showGuide && (
            <div className="grid gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:grid-cols-3">
              {[
                { num: 1, title: t.vocab.step1Title, desc: t.vocab.step1Desc },
                { num: 2, title: t.vocab.step2Title, desc: t.vocab.step2Desc },
                { num: 3, title: t.vocab.step3Title, desc: t.vocab.step3Desc },
              ].map((step) => (
                <div key={step.num} className="flex items-start gap-2.5">
                  <span
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-white"
                    style={{ backgroundColor: "var(--vibe-secondary, #0E7490)" }}
                  >
                    {step.num}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-snug text-vibe-ink">{step.title}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-vibe-sub">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* New Deck Metadata */}
          {mode === "new-deck" && (
            <div className="space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
              <TextField
                label={t.vocab.newDeckTitle}
                required
                placeholder={t.vocab.newDeckTitlePh}
                value={deckTitle}
                onChange={(e) => setDeckTitle(e.target.value)}
              />
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <TextField
                    label={t.vocab.topicTag}
                    value={deckTopicTag}
                    onChange={(e) => setDeckTopicTag(e.target.value)}
                  />
                </div>
                <div className="min-w-0">
                  <TextField
                    label={t.vocab.level}
                    value={deckLevelLabel}
                    onChange={(e) => setDeckLevelLabel(e.target.value)}
                  />
                </div>
                <div className="min-w-0">
                  <TextField
                    label={t.vocab.dailyNewCards}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={200}
                    value={deckNewCardsPerDay}
                    onChange={(e) => setDeckNewCardsPerDay(e.target.value)}
                  />
                </div>
              </div>
              <TextAreaField
                label={t.vocab.description}
                rows={2}
                value={deckDescription}
                onChange={(e) => setDeckDescription(e.target.value)}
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
            </div>
          )}

          {/* Mode & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="vibe-segmented"
              role="tablist"
              aria-label={t.vocab.importFormatLabel}
              onKeyDown={(e) =>
                handleTabListKeyDown(e, ["paste", "json"] as const, inputMode, (next) => {
                  setInputMode(next);
                  if (next === "json") {
                    setFileStructuredFormat(null);
                    setDetectedSuggestion(null);
                  }
                  setError(null);
                })
              }
            >
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "paste"}
                tabIndex={inputMode === "paste" ? 0 : -1}
                onClick={() => {
                  setInputMode("paste");
                  setError(null);
                }}
                className={`vibe-segmented-btn ${inputMode === "paste" ? "vibe-segmented-btn-active" : ""}`}
              >
                {t.vocab.copyPaste}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "json"}
                tabIndex={inputMode === "json" ? 0 : -1}
                onClick={() => {
                  setInputMode("json");
                  setFileStructuredFormat(null);
                  setDetectedSuggestion(null);
                  setError(null);
                }}
                className={`vibe-segmented-btn ${inputMode === "json" ? "vibe-segmented-btn-active" : ""}`}
              >
                JSON
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={fillSample}
                className="vibe-btn-ghost vibe-btn-sm text-vibe-secondary"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t.vocab.trySample}
              </button>
              <label className="vibe-btn-secondary vibe-btn-sm cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                {t.vocab.file}
                <input
                  type="file"
                  accept=".tsv,.csv,.json,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    void handleFilePick(file);
                  }}
                />
              </label>
            </div>
          </div>

          {/* Format & On-Demand Column Builder */}
          {inputMode === "paste" ? (
            <div className="space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
              {/* Row 1: Two clean delimiter selectors */}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {t.vocab.betweenColumns}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="vibe-segmented flex-wrap" role="group" aria-label={t.vocab.betweenColumns}>
                      <SegmentedPill
                        active={colSepChoice === "tab"}
                        label={t.vocab.tab}
                        onClick={() => {
                          setFileStructuredFormat(null);
                          setDetectedSuggestion(null);
                          resetRowOverrides();
                          setColSepChoice("tab");
                        }}
                      />
                      <SegmentedPill
                        active={colSepChoice === "comma"}
                        label={t.vocab.comma}
                        onClick={() => {
                          setFileStructuredFormat(null);
                          setDetectedSuggestion(null);
                          resetRowOverrides();
                          setColSepChoice("comma");
                        }}
                      />
                      <SegmentedPill
                        active={colSepChoice === "pipe"}
                        label="|"
                        onClick={() => {
                          setFileStructuredFormat(null);
                          setDetectedSuggestion(null);
                          resetRowOverrides();
                          setColSepChoice("pipe");
                        }}
                      />
                    </div>
                    <input
                      type="text"
                      aria-label={t.vocab.betweenColumns}
                      value={colSepChoice === "custom" ? customColSep : ""}
                      onFocus={() => {
                        setFileStructuredFormat(null);
                        setDetectedSuggestion(null);
                        setColSepChoice("custom");
                      }}
                      onChange={(e) => {
                        setFileStructuredFormat(null);
                        setDetectedSuggestion(null);
                        resetRowOverrides();
                        setColSepChoice("custom");
                        setCustomColSep(e.target.value);
                      }}
                      placeholder={t.vocab.customSepPlaceholder}
                      className="vibe-input vibe-input-sm w-20 font-mono font-semibold"
                    />
                  </div>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {t.vocab.betweenCards}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="vibe-segmented flex-wrap" role="group" aria-label={t.vocab.betweenCards}>
                      <SegmentedPill
                        active={cardChoice === "newline"}
                        label={t.vocab.newLine}
                        onClick={() => {
                          setFileStructuredFormat(null);
                          resetRowOverrides();
                          setCardChoice("newline");
                        }}
                      />
                      <SegmentedPill
                        active={cardChoice === "semicolon"}
                        label={t.vocab.semicolon}
                        onClick={() => {
                          setFileStructuredFormat(null);
                          resetRowOverrides();
                          setCardChoice("semicolon");
                        }}
                      />
                    </div>
                    <input
                      type="text"
                      aria-label={t.vocab.betweenCards}
                      value={cardChoice === "custom" ? customCardSep : ""}
                      onFocus={() => {
                        setFileStructuredFormat(null);
                        setCardChoice("custom");
                      }}
                      onChange={(e) => {
                        setFileStructuredFormat(null);
                        resetRowOverrides();
                        setCardChoice("custom");
                        setCustomCardSep(e.target.value);
                      }}
                      placeholder="\n\n"
                      className="vibe-input vibe-input-sm w-20 font-mono font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Interactive On-Demand Columns */}
              <div className="space-y-2 border-t border-vibe-border/70 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {t.vocab.columnOrderLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAutoDetectPos((v) => !v)}
                    aria-pressed={autoDetectPos}
                    className={autoDetectPos ? "vibe-pill vibe-pill-active" : "vibe-pill"}
                  >
                    <Check className={`h-3.5 w-3.5 ${autoDetectPos ? "opacity-100" : "opacity-35"}`} />
                    <span>{t.vocab.autoDetectPosToggle}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {columns.map((colKey, idx) => {
                    const isOptional = colKey !== "term" && colKey !== "definition";
                    return (
                      <div key={colKey} className="inline-flex items-center gap-1.5">
                        {idx > 0 && (
                          <span className="font-mono text-xs font-bold text-vibe-secondary">
                            {colSepGlyph}
                          </span>
                        )}
                        <div className="inline-flex items-center gap-0.5 rounded-lg border border-vibe-border bg-vibe-surface px-1.5 py-0.5 text-xs font-semibold text-vibe-ink shadow-2xs">
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => moveColumn(idx, -1)}
                              aria-label={t.vocab.moveColumnLeft.replace("{col}", colLabels[colKey])}
                              title={t.vocab.moveColumnLeft.replace("{col}", colLabels[colKey])}
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <span className="px-1">{colLabels[colKey]}</span>
                          {idx < columns.length - 1 && (
                            <button
                              type="button"
                              onClick={() => moveColumn(idx, 1)}
                              aria-label={t.vocab.moveColumnRight.replace("{col}", colLabels[colKey])}
                              title={t.vocab.moveColumnRight.replace("{col}", colLabels[colKey])}
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isOptional && (
                            <button
                              type="button"
                              onClick={() => removeColumn(colKey)}
                              aria-label={t.vocab.removeColumnAria.replace("{col}", colLabels[colKey])}
                              title={t.vocab.removeColumnAria.replace("{col}", colLabels[colKey])}
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost vibe-icon-btn-danger"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {primaryOptionalToAdd.map((optKey) => (
                    <button
                      key={optKey}
                      type="button"
                      onClick={() => addColumn(optKey)}
                      className="vibe-btn-secondary vibe-btn-sm border-dashed"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{colLabels[optKey]}</span>
                    </button>
                  ))}

                  {extraOptionalToAdd.length > 0 && (
                    <div className="relative" ref={moreColsRef}>
                      <button
                        type="button"
                        onClick={() => setShowMoreCols((v) => !v)}
                        aria-expanded={showMoreCols}
                        className="vibe-btn-secondary vibe-btn-sm border-dashed"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{t.vocab.moreColumns}</span>
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                      {showMoreCols && (
                        <div className="absolute left-0 top-full z-20 mt-1.5 min-w-[155px] rounded-xl border border-vibe-border bg-vibe-surface p-1 shadow-lg">
                          {extraOptionalToAdd.map((optKey) => (
                            <button
                              key={optKey}
                              type="button"
                              onClick={() => {
                                addColumn(optKey);
                                setShowMoreCols(false);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-vibe-ink transition hover:bg-vibe-muted"
                            >
                              <Plus className="h-3.5 w-3.5 text-vibe-secondary" />
                              <span>{colLabels[optKey]}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAutoDetectPos((v) => !v)}
                aria-pressed={autoDetectPos}
                className={autoDetectPos ? "vibe-pill vibe-pill-active" : "vibe-pill"}
              >
                <Check className={`h-3.5 w-3.5 ${autoDetectPos ? "opacity-100" : "opacity-35"}`} />
                <span>{t.vocab.autoDetectPosToggle}</span>
              </button>
            </div>
          )}

          {/* Auto-Detect Format Banner (on paste) */}
          {detectedSuggestion && inputMode === "paste" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-teal/35 bg-vibe-teal/8 px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-vibe-ink">
                <Wand2 className="h-3.5 w-3.5 shrink-0 text-vibe-secondary" />
                <span>
                  {t.vocab.detectedFormatPrefix}{" "}
                  <span className="rounded bg-vibe-surface px-1.5 py-0.5 font-mono font-bold text-vibe-secondary ring-1 ring-vibe-border">
                    {detectedLabel}
                  </span>{" "}
                  ({detectedSuggestion.colCount} {t.vocab.columnsUnit})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyDetectedSuggestion(detectedSuggestion)}
                  className="vibe-btn-primary vibe-btn-sm"
                >
                  {t.vocab.applyBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setDetectedSuggestion(null)}
                  aria-label={t.common.close}
                  title={t.common.close}
                  className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Side-by-Side Workspace: Editor + Live Preview */}
          <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <textarea
              rows={9}
              aria-label={mode === "new-deck" ? t.vocab.importModalTitleDeck : t.vocab.importModalTitle}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setError(null);
                resetRowOverrides();
                if (!e.target.value.trim()) setDetectedSuggestion(null);
              }}
              onPaste={(e) => {
                if (inputMode !== "paste") return;
                const pasted = e.clipboardData.getData("text");
                if (!pasted.trim() || rawText.trim().length > 0) return;
                const detected = detectImportFormat(pasted);
                if (!detected) return;
                const differs =
                  detected.sepChoice !== colSepChoice ||
                  detected.columns.join(",") !== columns.join(",");
                if (differs) {
                  setDetectedSuggestion(detected);
                }
              }}
              placeholder={placeholderText}
              className="vibe-textarea min-h-[230px] p-3.5 font-mono text-sm leading-relaxed"
            />

            <div className="flex min-h-[230px] max-h-[290px] flex-col rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                <span>
                  {t.vocab.livePreview}
                  {parsed.cards.length > 0 && (
                    <span className="ml-1.5 font-mono font-tabular">
                      ({finalCards.length}/{parsed.cards.length})
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-2 normal-case">
                  {excludedIndices.size > 0 && (
                    <button
                      type="button"
                      onClick={resetRowOverrides}
                      className="vibe-link inline-flex items-center gap-1 text-[11px]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {t.vocab.restoreSkipped} ({excludedIndices.size})
                    </button>
                  )}
                  {duplicateCount > 0 && (
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      <input
                        type="checkbox"
                        checked={skipDuplicates}
                        onChange={(e) => setSkipDuplicates(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-amber-600"
                      />
                      <span>
                        {t.vocab.skipDuplicates} ({duplicateCount})
                      </span>
                    </label>
                  )}
                </div>
              </div>

              {annotatedCards.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-4 text-center">
                  <FileText className="mb-2 h-6 w-6 text-vibe-dim opacity-60" />
                  <p className="text-xs font-semibold text-vibe-sub">
                    {t.vocab.previewEmptyTitle}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-vibe-dim">
                    {t.vocab.previewEmptyDesc}
                  </p>
                </div>
              ) : (
                <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
                  {annotatedCards.slice(0, 30).map(({ card: c, index, dupKind, isExcluded, willImport }) => (
                    <div
                      key={`${c.term}-${index}`}
                      className={`group space-y-1 rounded-lg border px-3 py-2 text-xs transition ${
                        !willImport
                          ? "border-vibe-border/40 bg-vibe-muted/40 opacity-55"
                          : dupKind
                            ? "border-amber-300/70 bg-amber-50/40 dark:border-amber-800/60 dark:bg-amber-950/20"
                            : "border-vibe-border/70 bg-vibe-surface"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className={`font-bold text-vibe-ink ${!willImport ? "line-through" : ""}`}>
                            {c.term}
                          </span>
                          {c.partOfSpeech && (
                            <span className="rounded bg-vibe-muted px-1.5 py-0.5 text-[10px] font-semibold text-vibe-sub">
                              {c.partOfSpeech}
                            </span>
                          )}
                          {(c.ipa || c.ipaUs) && (
                            <span className="font-mono text-[10px] text-vibe-dim">
                              {c.ipa ?? c.ipaUs}
                            </span>
                          )}
                          {dupKind && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              {dupKind === "existing" ? t.vocab.alreadyInDeck : t.vocab.duplicateBadge}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="max-w-[140px] truncate text-vibe-sub">{c.definition}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setExcludedIndices((prev) => {
                                const next = new Set(prev);
                                if (next.has(index)) next.delete(index);
                                else next.add(index);
                                return next;
                              });
                            }}
                            aria-label={isExcluded ? t.vocab.restoreSkipped : t.vocab.excludeCard}
                            title={isExcluded ? t.vocab.restoreSkipped : t.vocab.excludeCard}
                            className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                          >
                            {isExcluded ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <X className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      {(c.exampleSentence || c.exampleTranslation) && (
                        <div className="space-y-0.5 border-l-2 border-[var(--vibe-secondary,#0E7490)]/40 pl-2 text-[11px]">
                          {c.exampleSentence && (
                            <div className="text-vibe-sub">&ldquo;{c.exampleSentence}&rdquo;</div>
                          )}
                          {c.exampleTranslation && (
                            <div className="text-vibe-dim">{c.exampleTranslation}</div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {annotatedCards.length > 30 && (
                    <div className="rounded-lg border border-dashed border-vibe-border bg-vibe-surface/70 px-3 py-2 text-center text-[11px] font-semibold text-vibe-dim">
                      {t.vocab.previewTruncatedNote
                        .replace("{shown}", "30")
                        .replace("{total}", String(annotatedCards.length))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Expandable Skipped-Line Diagnostics */}
          {showErrorDetails && parsed.errors.length > 0 && (
            <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-amber-300/70 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
              {parsed.errors.map((msg, idx) => (
                <div key={idx} className="text-[11px]">
                  • {msg}
                </div>
              ))}
            </div>
          )}

          {error && <Alert variation="error">{error}</Alert>}
        </div>

        {/* Footer */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-vibe-border pt-4">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold sm:text-sm">
            {!rawText.trim() ? (
              <span className="text-vibe-dim">{t.vocab.nothingPasted}</span>
            ) : finalCards.length > 0 ? (
              <span className="text-emerald-700 dark:text-emerald-400">
                {finalCards.length}{" "}
                {pickCountUnit(finalCards.length, t.vocab.cardReadySingular, t.vocab.cardsReady, locale)}
              </span>
            ) : parsed.cards.length > 0 ? (
              <span className="text-rose-600 dark:text-rose-400">
                {t.vocab.allCardsSkippedError}
              </span>
            ) : (
              <span className="text-rose-600 dark:text-rose-400">
                {parsed.errors[0] ?? t.vocab.noMatchingCardsError}
              </span>
            )}

            {parsed.errors.length > 0 && (
              <button
                type="button"
                aria-expanded={showErrorDetails}
                onClick={() => setShowErrorDetails((v) => !v)}
                className="vibe-pill border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950/70"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>
                  {parsed.errors.length}{" "}
                  {pickCountUnit(
                    parsed.errors.length,
                    t.vocab.lineSkippedSingular,
                    t.vocab.linesSkipped,
                    locale,
                  )}
                </span>
                {showErrorDetails ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!busy) onClose();
              }}
              className="vibe-btn-secondary"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={!canImport}
              onClick={handleImport}
              className="vibe-btn-primary"
            >
              {busy ? t.vocab.importing : t.vocab.importCardsBtn}
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}

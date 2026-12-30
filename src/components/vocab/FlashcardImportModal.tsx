"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, SelectField, TextField } from "@aws-amplify/ui-react";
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
      onClick={onClick}
      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
        active
          ? "bg-[var(--vibe-secondary,#0E7490)] text-white shadow-2xs"
          : "text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink"
      }`}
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
  classrooms?: Array<{ id: string; title: string; isIeltsClass?: boolean }>;
  directStudents?: Array<{ id: string; name: string; email: string }>;
  onSuccess: (result: { imported: number; deckId?: string }) => void;
}) {
  const { t } = useLocale();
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
  const [visibility, setVisibility] = useState<
    "PRIVATE" | "CLASSROOM" | "GENERAL_STUDENTS" | "DIRECT_STUDENT" | "PUBLIC_TEMPLATE"
  >(
    role === "STUDENT" ? "PRIVATE" : classrooms.length > 0 ? "CLASSROOM" : "GENERAL_STUDENTS",
  );
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id ?? "");
  const [targetStudentId, setTargetStudentId] = useState(directStudents[0]?.id ?? "");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showMoreCols) setShowMoreCols(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, showMoreCols]);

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
      return parseFlashcardsImport(rawText, "json", { autoDetectPos });
    }
    if (fileStructuredFormat) {
      return parseFlashcardsImport(rawText, fileStructuredFormat, { autoDetectPos });
    }
    return parseCustomFlashcards(rawText, {
      termSep: effectiveColSep,
      cardSep: effectiveCardSep,
      columns,
      autoDetectPos,
    });
  }, [
    rawText,
    inputMode,
    fileStructuredFormat,
    effectiveColSep,
    effectiveCardSep,
    columns,
    autoDetectPos,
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
      ipa: "IPA (UK)",
      ipaUs: "IPA (US)",
    }),
    [t.vocab.term, t.vocab.definition, t.vocab.exampleLabel, t.vocab.exampleTranslation, t.vocab.partOfSpeech],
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

  const canImport =
    finalCards.length > 0 &&
    !busy &&
    (mode === "existing-deck" || deckTitle.trim().length >= 2);

  async function handleFilePick(file: File | undefined) {
    if (!file) return;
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

      const body =
        mode === "new-deck"
          ? {
              title: deckTitle.trim(),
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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Import failed");
        return;
      }
      setRawText("");
      setDeckTitle("");
      setFileStructuredFormat(null);
      setDetectedSuggestion(null);
      resetRowOverrides();
      onSuccess({ imported: data.imported, deckId: data.deck?.id });
    } catch {
      setError("Network error while importing flashcards.");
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
    <div
      className="vibe-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "new-deck" ? t.vocab.importModalTitleDeck : t.vocab.importModalTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vibe-card relative flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden p-0 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-vibe-border px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold tracking-tight text-vibe-ink sm:text-xl">
              {mode === "new-deck" ? t.vocab.importModalTitleDeck : t.vocab.importModalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-vibe-sub sm:text-sm">
              {t.vocab.importModalSubtitle}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              aria-expanded={showGuide}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                showGuide
                  ? "border-[var(--vibe-secondary,#0E7490)]/50 bg-[var(--vibe-secondary,#0E7490)]/12 text-[var(--vibe-secondary,#0E7490)]"
                  : "border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.vocab.importGuideToggle}</span>
              {showGuide ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-vibe-border bg-vibe-canvas text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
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
            <div className="grid gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:grid-cols-2">
              <div className={role === "STUDENT" ? "sm:col-span-2" : "min-w-0"}>
                <TextField
                  label={t.vocab.newDeckTitle}
                  required
                  placeholder="e.g. Academic Word List — Week 3"
                  value={deckTitle}
                  onChange={(e) => setDeckTitle(e.target.value)}
                />
              </div>
              {role !== "STUDENT" && (
                <div className="min-w-0">
                  <SelectField
                    label={t.vocab.visibility}
                    value={visibility}
                    onChange={(e) =>
                      setVisibility(
                        e.target.value as
                          | "PRIVATE"
                          | "CLASSROOM"
                          | "GENERAL_STUDENTS"
                          | "DIRECT_STUDENT"
                          | "PUBLIC_TEMPLATE",
                      )
                    }
                  >
                    {classrooms.length > 0 && (
                      <option value="CLASSROOM">{t.vocab.shareWithClassroom}</option>
                    )}
                    <option value="GENERAL_STUDENTS">{t.vocab.generalStudentsVisibility}</option>
                    {directStudents.length > 0 && (
                      <option value="DIRECT_STUDENT">{t.vocab.directStudentVisibility}</option>
                    )}
                    <option value="PUBLIC_TEMPLATE">{t.vocab.publicTemplate}</option>
                    <option value="PRIVATE">{t.vocab.privateDeck}</option>
                  </SelectField>
                </div>
              )}
              {role !== "STUDENT" && visibility === "CLASSROOM" && classrooms.length > 0 && (
                <div className="min-w-0 sm:col-span-2">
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
              {role !== "STUDENT" && visibility === "DIRECT_STUDENT" && directStudents.length > 0 && (
                <div className="min-w-0 sm:col-span-2">
                  <SelectField
                    label={t.exercises.selectStudentLabel}
                    value={targetStudentId}
                    onChange={(e) => setTargetStudentId(e.target.value)}
                  >
                    {directStudents.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.email})
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}
            </div>
          )}

          {/* Mode & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-vibe-border bg-vibe-canvas p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setInputMode("paste");
                  setError(null);
                }}
                className={`rounded-lg px-3 py-1.5 transition ${
                  inputMode === "paste"
                    ? "vibe-brand-bg text-white shadow-2xs"
                    : "text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                {t.vocab.copyPaste}
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode("json");
                  setFileStructuredFormat(null);
                  setDetectedSuggestion(null);
                  setError(null);
                }}
                className={`rounded-lg px-3 py-1.5 transition ${
                  inputMode === "json"
                    ? "vibe-brand-bg text-white shadow-2xs"
                    : "text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                JSON
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={fillSample}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--vibe-secondary,#0E7490)] transition hover:bg-[var(--vibe-secondary,#0E7490)]/10"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t.vocab.trySample}
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs font-semibold text-vibe-ink transition hover:bg-vibe-muted">
                <Upload className="h-3.5 w-3.5" />
                {t.vocab.file}
                <input
                  type="file"
                  accept=".tsv,.csv,.json,.txt"
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          {/* Format & On-Demand Column Builder */}
          {inputMode === "paste" ? (
            <div className="space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
              {/* Row 1: Two clean delimiter selectors */}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {t.vocab.betweenColumns}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 rounded-xl border border-vibe-border bg-vibe-muted/60 p-1">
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
                      className={`w-16 rounded-lg border px-2 py-1 font-mono text-xs font-semibold transition focus:outline-none ${
                        colSepChoice === "custom"
                          ? "border-[var(--vibe-secondary,#0E7490)] bg-vibe-surface text-vibe-ink"
                          : "border-transparent bg-transparent text-vibe-sub placeholder:text-vibe-dim hover:bg-vibe-surface/60"
                      }`}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {t.vocab.betweenCards}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 rounded-xl border border-vibe-border bg-vibe-muted/60 p-1">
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
                      className={`w-16 rounded-lg border px-2 py-1 font-mono text-xs font-semibold transition focus:outline-none ${
                        cardChoice === "custom"
                          ? "border-[var(--vibe-secondary,#0E7490)] bg-vibe-surface text-vibe-ink"
                          : "border-transparent bg-transparent text-vibe-sub placeholder:text-vibe-dim hover:bg-vibe-surface/60"
                      }`}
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
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      autoDetectPos
                        ? "border-[var(--vibe-secondary,#0E7490)]/45 bg-[var(--vibe-secondary,#0E7490)]/10 text-[var(--vibe-secondary,#0E7490)]"
                        : "border-vibe-border bg-vibe-surface text-vibe-sub hover:text-vibe-ink"
                    }`}
                  >
                    <span
                      className={`flex h-3 w-3 items-center justify-center rounded-full ${
                        autoDetectPos
                          ? "bg-[var(--vibe-secondary,#0E7490)] text-white"
                          : "border border-vibe-border-strong"
                      }`}
                    >
                      {autoDetectPos && <Check className="h-2 w-2 stroke-[3]" />}
                    </span>
                    <span>{t.vocab.autoDetectPosToggle}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {columns.map((colKey, idx) => {
                    const isOptional = colKey !== "term" && colKey !== "definition";
                    return (
                      <div key={colKey} className="inline-flex items-center gap-1.5">
                        {idx > 0 && (
                          <span className="font-mono text-xs font-bold text-[var(--vibe-secondary,#0E7490)]">
                            {colSepGlyph}
                          </span>
                        )}
                        <div className="inline-flex items-center gap-1 rounded-lg border border-vibe-border bg-vibe-surface px-2 py-1 text-xs font-semibold text-vibe-ink shadow-2xs">
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => moveColumn(idx, -1)}
                              aria-label={`Move ${colLabels[colKey]} left`}
                              className="rounded p-0.5 text-vibe-dim transition hover:bg-vibe-muted hover:text-vibe-ink"
                            >
                              <ChevronLeft className="h-3 w-3" />
                            </button>
                          )}
                          <span className="px-0.5">{colLabels[colKey]}</span>
                          {idx < columns.length - 1 && (
                            <button
                              type="button"
                              onClick={() => moveColumn(idx, 1)}
                              aria-label={`Move ${colLabels[colKey]} right`}
                              className="rounded p-0.5 text-vibe-dim transition hover:bg-vibe-muted hover:text-vibe-ink"
                            >
                              <ChevronRight className="h-3 w-3" />
                            </button>
                          )}
                          {isOptional && (
                            <button
                              type="button"
                              onClick={() => removeColumn(colKey)}
                              aria-label={`Remove ${colLabels[colKey]}`}
                              className="ml-0.5 rounded p-0.5 text-vibe-dim transition hover:bg-rose-500/15 hover:text-rose-500"
                            >
                              <X className="h-3 w-3" />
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
                      className="inline-flex items-center gap-1 rounded-lg border border-dashed border-vibe-border-strong px-2.5 py-1 text-xs font-semibold text-vibe-sub transition hover:border-[var(--vibe-secondary,#0E7490)] hover:bg-[var(--vibe-secondary,#0E7490)]/8 hover:text-[var(--vibe-secondary,#0E7490)]"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{colLabels[optKey]}</span>
                    </button>
                  ))}

                  {extraOptionalToAdd.length > 0 && (
                    <div className="relative" ref={moreColsRef}>
                      <button
                        type="button"
                        onClick={() => setShowMoreCols((v) => !v)}
                        aria-expanded={showMoreCols}
                        className="inline-flex items-center gap-1 rounded-lg border border-dashed border-vibe-border px-2.5 py-1 text-xs font-semibold text-vibe-dim transition hover:border-vibe-border-strong hover:text-vibe-ink"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{t.vocab.moreColumns}</span>
                        <ChevronDown className="h-3 w-3" />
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
                              <Plus className="h-3 w-3 text-[var(--vibe-secondary,#0E7490)]" />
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
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  autoDetectPos
                    ? "border-[var(--vibe-secondary,#0E7490)]/50 bg-[var(--vibe-secondary,#0E7490)]/12 text-[var(--vibe-secondary,#0E7490)]"
                    : "border-vibe-border bg-vibe-surface text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                <span
                  className={`flex h-3.5 w-3.5 items-center justify-center rounded-full ${
                    autoDetectPos
                      ? "bg-[var(--vibe-secondary,#0E7490)] text-white"
                      : "border border-vibe-border-strong"
                  }`}
                >
                  {autoDetectPos && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                </span>
                <span>{t.vocab.autoDetectPosToggle}</span>
              </button>
            </div>
          )}

          {/* Auto-Detect Format Banner (on paste) */}
          {detectedSuggestion && inputMode === "paste" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--vibe-secondary,#0E7490)]/35 bg-[var(--vibe-secondary,#0E7490)]/8 px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-vibe-ink">
                <Wand2 className="h-3.5 w-3.5 shrink-0 text-[var(--vibe-secondary,#0E7490)]" />
                <span>
                  {t.vocab.detectedFormatPrefix}{" "}
                  <span className="rounded bg-vibe-surface px-1.5 py-0.5 font-mono font-bold text-[var(--vibe-secondary,#0E7490)] ring-1 ring-vibe-border">
                    {detectedLabel}
                  </span>{" "}
                  ({detectedSuggestion.colCount} {t.vocab.columnsUnit})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyDetectedSuggestion(detectedSuggestion)}
                  className="rounded-lg bg-[var(--vibe-secondary,#0E7490)] px-2.5 py-1 text-xs font-bold text-white transition hover:opacity-90"
                >
                  {t.vocab.applyBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setDetectedSuggestion(null)}
                  aria-label={t.common.close}
                  className="rounded-lg p-1 text-vibe-dim hover:bg-vibe-surface hover:text-vibe-ink"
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
              onKeyDown={(e) => {
                if (e.key === "Tab" && inputMode === "paste") {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const start = el.selectionStart;
                  const end = el.selectionEnd;
                  const next = rawText.slice(0, start) + "\t" + rawText.slice(end);
                  setRawText(next);
                  requestAnimationFrame(() => {
                    el.selectionStart = el.selectionEnd = start + 1;
                  });
                }
              }}
              placeholder={placeholderText}
              className="min-h-[230px] w-full rounded-xl border border-vibe-border-strong bg-vibe-canvas p-3.5 font-mono text-sm leading-relaxed text-vibe-ink placeholder:text-vibe-dim focus:border-[var(--vibe-secondary,#0E7490)] focus:outline-none"
            />

            <div className="flex min-h-[230px] max-h-[290px] flex-col rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                <span>
                  {t.vocab.livePreview}
                  {parsed.cards.length > 0 && (
                    <span className="ml-1.5 font-mono">
                      ({finalCards.length}/{parsed.cards.length})
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-2 normal-case">
                  {excludedIndices.size > 0 && (
                    <button
                      type="button"
                      onClick={resetRowOverrides}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--vibe-secondary,#0E7490)] hover:underline"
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
                            className="rounded p-0.5 text-vibe-dim transition hover:bg-vibe-muted hover:text-vibe-ink"
                          >
                            {isExcluded ? (
                              <RotateCcw className="h-3 w-3" />
                            ) : (
                              <X className="h-3 w-3" />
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
                </div>
              )}
            </div>
          </div>

          {/* Expandable Skipped-Line Diagnostics */}
          {showErrorDetails && parsed.errors.length > 0 && (
            <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-amber-300/70 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
              {parsed.errors.map((msg, idx) => (
                <div key={idx} className="font-mono text-[11px]">
                  • {msg}
                </div>
              ))}
            </div>
          )}

          {error && <Alert variation="error">{error}</Alert>}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vibe-border bg-vibe-surface px-5 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold sm:text-sm">
            {!rawText.trim() ? (
              <span className="text-vibe-dim">{t.vocab.nothingPasted}</span>
            ) : finalCards.length > 0 ? (
              <span className="text-emerald-700 dark:text-emerald-400">
                {finalCards.length} {t.vocab.cardsReady}
              </span>
            ) : (
              <span className="text-rose-600 dark:text-rose-400">
                {parsed.errors[0] ?? "No matching cards found"}
              </span>
            )}

            {parsed.errors.length > 0 && (
              <button
                type="button"
                onClick={() => setShowErrorDetails((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
              >
                <AlertTriangle className="h-3 w-3" />
                <span>
                  {parsed.errors.length} {t.vocab.linesSkipped}
                </span>
                {showErrorDetails ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <Button onClick={onClose}>{t.common.cancel}</Button>
            <button
              type="button"
              disabled={!canImport}
              onClick={handleImport}
              className="vibe-btn-primary"
            >
              {busy ? t.vocab.importing : t.common.import}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

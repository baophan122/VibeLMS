"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Button, SelectField, TextField } from "@aws-amplify/ui-react";
import { Copy, MoreHorizontal, Upload, X, FileText, ArrowRight } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  parseCustomFlashcards,
  parseFlashcardsImport,
  SAMPLE_FLASHCARD_TSV,
} from "@/lib/vocab/importer";

export type TermSepChoice = "tab" | "comma" | "custom";
export type ExampleSepChoice = "none" | "pipe" | "custom";
export type CardSepChoice = "newline" | "semicolon" | "custom";

function RadioOption({
  checked,
  label,
  onClick,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2.5 text-left text-sm font-medium text-vibe-ink"
    >
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition"
        style={{
          borderColor: checked ? "var(--vibe-secondary, #0E7490)" : "#64748b",
        }}
      >
        {checked && (
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: "var(--vibe-secondary, #0E7490)" }}
          />
        )}
      </span>
      <span>{label}</span>
    </button>
  );
}

export function FlashcardImportModal({
  open,
  onClose,
  mode,
  deckId,
  role,
  classrooms = [],
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  mode: "existing-deck" | "new-deck";
  deckId?: string;
  role?: "ADMIN" | "TEACHER" | "STUDENT";
  classrooms?: Array<{ id: string; title: string; isIeltsClass?: boolean }>;
  onSuccess: (result: { imported: number; deckId?: string }) => void;
}) {
  const { t } = useLocale();
  const [inputMode, setInputMode] = useState<"paste" | "json">("paste");
  const [termChoice, setTermChoice] = useState<TermSepChoice>("tab");
  const [customTermSep, setCustomTermSep] = useState("-");
  const [exampleChoice, setExampleChoice] = useState<ExampleSepChoice>("none");
  const [customExampleSep, setCustomExampleSep] = useState("//");
  const [cardChoice, setCardChoice] = useState<CardSepChoice>("newline");
  const [customCardSep, setCustomCardSep] = useState("\\n\\n");
  const [rawText, setRawText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New-deck metadata when mode === "new-deck"
  const [deckTitle, setDeckTitle] = useState("");
  const [visibility, setVisibility] = useState<
    "PRIVATE" | "CLASSROOM" | "GENERAL_STUDENTS" | "PUBLIC_TEMPLATE"
  >(
    role === "STUDENT" ? "PRIVATE" : classrooms.length > 0 ? "CLASSROOM" : "GENERAL_STUDENTS",
  );
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id ?? "");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const effectiveTermSep =
    termChoice === "tab" ? "\t" : termChoice === "comma" ? "," : customTermSep;
  const effectiveExampleSep =
    exampleChoice === "none" ? "" : exampleChoice === "pipe" ? "|" : customExampleSep;
  const effectiveCardSep =
    cardChoice === "newline" ? "\n" : cardChoice === "semicolon" ? ";" : customCardSep;

  const parsed = useMemo(() => {
    if (!rawText.trim()) return { cards: [], errors: [] };
    if (inputMode === "json") {
      return parseFlashcardsImport(rawText, "json");
    }
    return parseCustomFlashcards(rawText, {
      termSep: effectiveTermSep,
      cardSep: effectiveCardSep,
      exampleSep: effectiveExampleSep,
    });
  }, [rawText, inputMode, effectiveTermSep, effectiveExampleSep, effectiveCardSep]);

  const termPreviewGlyph =
    termChoice === "tab" ? "    " : termChoice === "comma" ? ", " : ` ${customTermSep || "-"} `;
  const examplePreviewPart =
    exampleChoice === "none"
      ? ""
      : ` ${exampleChoice === "pipe" ? "|" : customExampleSep || "//"} Example sentence`;
  const cardPreviewHint =
    cardChoice === "newline"
      ? "one per line"
      : cardChoice === "semicolon"
        ? "separated by semicolons"
        : `separated by ${customCardSep || "\\n\\n"}`;

  const canImport =
    parsed.cards.length > 0 &&
    !busy &&
    (mode === "existing-deck" || deckTitle.trim().length >= 2);

  async function handleFilePick(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    setError(null);
    if (file.name.toLowerCase().endsWith(".json")) {
      setInputMode("json");
    } else if (file.name.toLowerCase().endsWith(".csv")) {
      setInputMode("paste");
      setTermChoice("comma");
      setCardChoice("newline");
    } else {
      setInputMode("paste");
      setTermChoice("tab");
      setCardChoice("newline");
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

      const body =
        mode === "new-deck"
          ? {
              title: deckTitle.trim(),
              visibility: role === "STUDENT" ? "PRIVATE" : visibility,
              classroomId: visibility === "CLASSROOM" && classroomId ? classroomId : null,
              format: inputMode === "json" ? "json" : "custom",
              content: rawText,
              termSep: effectiveTermSep,
              exampleSep: effectiveExampleSep,
              cardSep: effectiveCardSep,
            }
          : {
              format: inputMode === "json" ? "json" : "custom",
              content: rawText,
              termSep: effectiveTermSep,
              exampleSep: effectiveExampleSep,
              cardSep: effectiveCardSep,
            };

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
      onSuccess({ imported: data.imported, deckId: data.deck?.id });
    } catch {
      setError("Network error while importing flashcards.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="vibe-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Import flashcards"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vibe-card relative max-h-[92dvh] w-full max-w-5xl overflow-x-hidden overflow-y-auto p-4 shadow-2xl sm:p-8">
        {/* Top Close Circle */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close import modal"
          className="absolute right-3.5 top-3.5 flex h-9 w-9 items-center justify-center rounded-full border border-vibe-border-strong bg-vibe-surface text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink sm:right-5 sm:top-5 sm:h-10 sm:w-10"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header */}
        <div className="pr-12 sm:pr-14">
          <h2 className="text-xl font-extrabold tracking-tight text-vibe-ink sm:text-2xl">
            {mode === "new-deck" ? t.vocab.importModalTitleDeck : t.vocab.importModalTitle}
          </h2>
          <p className="mt-1 text-sm text-vibe-sub">
            {t.vocab.importModalSubtitle}
          </p>
        </div>

        {/* 2-Column Knowt-style Layout */}
        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_1.3fr] lg:gap-0">
          {/* LEFT: 3-Step Visual Guide */}
          <div className="space-y-6 lg:border-r lg:border-vibe-border lg:pr-8">
            {/* Step 1 */}
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:gap-4">
              <div className="flex h-24 w-28 shrink-0 flex-col justify-center rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs dark:border-slate-700 dark:bg-slate-800">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[9px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-200">
                    U
                  </span>
                  <div className="min-w-0">
                    <div className="text-[7px] text-slate-400">Created by</div>
                    <div className="truncate text-[8px] font-bold text-slate-800 dark:text-slate-100">
                      your username
                    </div>
                  </div>
                </div>
                <div className="mt-2 rounded bg-blue-50 px-1.5 py-0.5 text-[7px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  added to your class
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white"
                    style={{ backgroundColor: "var(--vibe-secondary, #0E7490)" }}
                  >
                    1
                  </span>
                  <p className="text-sm font-bold leading-snug text-vibe-ink">
                    {t.vocab.step1Title}
                  </p>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-vibe-sub">
                  {t.vocab.step1Desc}
                </p>
              </div>
            </div>

            {/* Step 2 */}
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:gap-4">
              <div className="relative flex h-24 w-28 shrink-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-2 shadow-xs dark:border-slate-700 dark:bg-slate-800">
                <div className="flex items-center justify-between">
                  <span className="h-1.5 w-10 rounded bg-slate-200 dark:bg-slate-700" />
                  <MoreHorizontal className="h-3.5 w-3.5 text-slate-500" />
                </div>
                <div className="ml-auto w-[72px] space-y-1 rounded-md border border-slate-200 bg-slate-50 p-1 shadow-xs dark:border-slate-600 dark:bg-slate-900">
                  <div className="h-1.5 w-10 rounded bg-slate-200 dark:bg-slate-700" />
                  <div className="flex items-center gap-1 rounded bg-cyan-600/15 px-1 py-0.5 text-[7px] font-extrabold text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300">
                    Export
                  </div>
                  <div className="h-1.5 w-8 rounded bg-slate-200 dark:bg-slate-700" />
                </div>
                <div className="h-1.5 w-12 rounded bg-slate-100 dark:bg-slate-700/60" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white"
                    style={{ backgroundColor: "var(--vibe-secondary, #0E7490)" }}
                  >
                    2
                  </span>
                  <p className="text-sm font-bold leading-snug text-vibe-ink">
                    {t.vocab.step2Title}
                  </p>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-vibe-sub">
                  {t.vocab.step2Desc}
                </p>
              </div>
            </div>

            {/* Step 3 */}
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:gap-4">
              <div className="flex h-24 w-28 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-700 dark:bg-slate-800">
                <div className="relative flex items-center">
                  <div className="flex h-12 w-10 items-center justify-center rounded-md bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="-ml-3 flex h-12 w-10 items-center justify-center rounded-md bg-sky-500 text-white shadow-sm">
                    <Copy className="h-4 w-4" />
                  </div>
                  <ArrowRight className="absolute -left-2 bottom-1 h-4 w-4 rounded-full bg-rose-500 p-0.5 text-white shadow" />
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white"
                    style={{ backgroundColor: "var(--vibe-secondary, #0E7490)" }}
                  >
                    3
                  </span>
                  <p className="text-sm font-bold leading-snug text-vibe-ink">
                    {t.vocab.step3Title}
                  </p>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-vibe-sub">
                  {t.vocab.step3Desc}
                </p>
              </div>
            </div>
          </div>

          {/* RIGHT: Delimiters + Textarea + Live Status & Import */}
          <div className="space-y-5 lg:pl-8">
            {/* Optional New Deck fields */}
            {mode === "new-deck" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className={role !== "STUDENT" && classrooms.length > 0 ? "min-w-0 sm:col-span-2" : "min-w-0 sm:col-span-2"}>
                  <TextField
                    label={t.vocab.newDeckTitle}
                    required
                    placeholder="e.g. Academic Word List — Week 3"
                    value={deckTitle}
                    onChange={(e) => setDeckTitle(e.target.value)}
                  />
                </div>
                {role !== "STUDENT" && (
                  <>
                    <div className="min-w-0 sm:col-span-2">
                      <SelectField
                        label={t.vocab.visibility}
                        value={visibility}
                        onChange={(e) =>
                          setVisibility(
                            e.target.value as
                              | "PRIVATE"
                              | "CLASSROOM"
                              | "GENERAL_STUDENTS"
                              | "PUBLIC_TEMPLATE",
                          )
                        }
                      >
                        {classrooms.length > 0 && (
                          <option value="CLASSROOM">{t.vocab.shareWithClassroom}</option>
                        )}
                        <option value="GENERAL_STUDENTS">{t.vocab.generalStudentsVisibility}</option>
                        <option value="PUBLIC_TEMPLATE">{t.vocab.publicTemplate}</option>
                        <option value="PRIVATE">{t.vocab.privateDeck}</option>
                      </SelectField>
                    </div>
                    {visibility === "CLASSROOM" && classrooms.length > 0 && (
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
                  </>
                )}
              </div>
            )}

            {/* Top Utility Row: Paste vs JSON + File Upload */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-vibe-border bg-vibe-canvas p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setInputMode("paste");
                    setError(null);
                  }}
                  className={`rounded-md px-3 py-1 transition ${
                    inputMode === "paste" ? "vibe-brand-bg text-white" : "text-vibe-sub hover:text-vibe-ink"
                  }`}
                >
                  {t.vocab.copyPaste}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInputMode("json");
                    setError(null);
                  }}
                  className={`rounded-md px-3 py-1 transition ${
                    inputMode === "json" ? "vibe-brand-bg text-white" : "text-vibe-sub hover:text-vibe-ink"
                  }`}
                >
                  JSON
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setInputMode("paste");
                    setTermChoice("tab");
                    setExampleChoice("none");
                    setCardChoice("newline");
                    setRawText(SAMPLE_FLASHCARD_TSV);
                  }}
                  className="text-xs font-semibold text-[var(--vibe-secondary,#0E7490)] hover:underline"
                >
                  {t.vocab.trySample}
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-semibold text-vibe-ink hover:bg-vibe-muted">
                  <Upload className="h-3.5 w-3.5" /> {t.vocab.file}
                  <input
                    type="file"
                    accept=".tsv,.csv,.json,.txt"
                    className="hidden"
                    onChange={(e) => handleFilePick(e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>

            {/* Delimiter Radio Groups (only for Paste mode) */}
            {inputMode === "paste" && (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                <div>
                  <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                    {t.vocab.betweenTermDef}
                  </div>
                  <div className="space-y-2.5">
                    <RadioOption
                      checked={termChoice === "tab"}
                      label={t.vocab.tab}
                      onClick={() => setTermChoice("tab")}
                    />
                    <RadioOption
                      checked={termChoice === "comma"}
                      label={t.vocab.comma}
                      onClick={() => setTermChoice("comma")}
                    />
                    <div className="flex items-center gap-2">
                      <RadioOption
                        checked={termChoice === "custom"}
                        label=""
                        onClick={() => setTermChoice("custom")}
                      />
                      <input
                        type="text"
                        aria-label="Custom term and definition delimiter"
                        value={customTermSep}
                        onFocus={() => setTermChoice("custom")}
                        onChange={(e) => {
                          setTermChoice("custom");
                          setCustomTermSep(e.target.value);
                        }}
                        placeholder="-"
                        className="w-24 rounded-full border border-vibe-border bg-vibe-muted px-3 py-1 font-mono text-xs font-semibold text-vibe-ink focus:border-[var(--vibe-secondary,#0E7490)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                    {t.vocab.betweenTermExample}
                  </div>
                  <div className="space-y-2.5">
                    <RadioOption
                      checked={exampleChoice === "none"}
                      label={t.vocab.exampleSepNone}
                      onClick={() => setExampleChoice("none")}
                    />
                    <RadioOption
                      checked={exampleChoice === "pipe"}
                      label={t.vocab.pipeSep}
                      onClick={() => setExampleChoice("pipe")}
                    />
                    <div className="flex items-center gap-2">
                      <RadioOption
                        checked={exampleChoice === "custom"}
                        label=""
                        onClick={() => setExampleChoice("custom")}
                      />
                      <input
                        type="text"
                        aria-label="Custom example separator"
                        value={customExampleSep}
                        onFocus={() => setExampleChoice("custom")}
                        onChange={(e) => {
                          setExampleChoice("custom");
                          setCustomExampleSep(e.target.value);
                        }}
                        placeholder="//"
                        className="w-24 rounded-full border border-vibe-border bg-vibe-muted px-3 py-1 font-mono text-xs font-semibold text-vibe-ink focus:border-[var(--vibe-secondary,#0E7490)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                    {t.vocab.betweenCards}
                  </div>
                  <div className="space-y-2.5">
                    <RadioOption
                      checked={cardChoice === "newline"}
                      label={t.vocab.newLine}
                      onClick={() => setCardChoice("newline")}
                    />
                    <RadioOption
                      checked={cardChoice === "semicolon"}
                      label={t.vocab.semicolon}
                      onClick={() => setCardChoice("semicolon")}
                    />
                    <div className="flex items-center gap-2">
                      <RadioOption
                        checked={cardChoice === "custom"}
                        label=""
                        onClick={() => setCardChoice("custom")}
                      />
                      <input
                        type="text"
                        aria-label="Custom card separator delimiter"
                        value={customCardSep}
                        onFocus={() => setCardChoice("custom")}
                        onChange={(e) => {
                          setCardChoice("custom");
                          setCustomCardSep(e.target.value);
                        }}
                        placeholder="\n\n"
                        className="w-24 rounded-full border border-vibe-border bg-vibe-muted px-3 py-1 font-mono text-xs font-semibold text-vibe-ink focus:border-[var(--vibe-secondary,#0E7490)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Paste Box */}
            <textarea
              rows={8}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setError(null);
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
              placeholder={
                inputMode === "json"
                  ? '[{"term":"wood (noun)","definition":"Hard fibrous material from trees","exampleSentence":"The table is made of solid wood."}]'
                  : `Paste your cards here, ${cardPreviewHint}\nwood (noun)${examplePreviewPart}${termPreviewGlyph}Hard fibrous material from trees`
              }
              className="w-full rounded-2xl border border-vibe-border-strong bg-vibe-canvas p-4 font-mono text-sm text-vibe-ink placeholder:text-vibe-dim focus:border-[var(--vibe-secondary,#0E7490)] focus:outline-none"
            />

            {/* Live Parsed Preview */}
            {parsed.cards.length > 0 && (
              <div className="max-h-44 space-y-2 overflow-y-auto rounded-xl border border-vibe-border bg-vibe-canvas p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                  {t.vocab.livePreview} ({Math.min(5, parsed.cards.length)} / {parsed.cards.length})
                </div>
                {parsed.cards.slice(0, 5).map((c, idx) => (
                  <div
                    key={`${c.term}-${idx}`}
                    className="space-y-1 rounded-lg border border-vibe-border/60 bg-vibe-surface px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-vibe-ink">{c.term}</span>
                        {c.partOfSpeech && (
                          <span className="rounded bg-vibe-muted px-1.5 py-0.5 text-[10px] font-bold uppercase text-vibe-sub">
                            {c.partOfSpeech}
                          </span>
                        )}
                      </div>
                      <span className="min-w-0 truncate text-vibe-sub">{c.definition}</span>
                    </div>
                    {c.exampleSentence && (
                      <div className="border-l-2 border-vibe-border pl-2 text-[11px] text-vibe-dim">
                        &ldquo;{c.exampleSentence}&rdquo;
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {error && <Alert variation="error">{error}</Alert>}

            {/* Bottom Status & Import Button */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-sm font-semibold">
                {!rawText.trim() ? (
                  <span className="text-vibe-dim">{t.vocab.nothingPasted}</span>
                ) : parsed.cards.length > 0 ? (
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {parsed.cards.length} {t.vocab.cardsReady}
                    {parsed.errors.length > 0 ? ` (${parsed.errors.length})` : ""}
                  </span>
                ) : (
                  <span className="text-rose-600 dark:text-rose-400">
                    {parsed.errors[0] ?? "No matching cards found"}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <Button onClick={onClose}>{t.common.cancel}</Button>
                <button
                  type="button"
                  disabled={!canImport}
                  onClick={handleImport}
                  className="vibe-btn-primary rounded-full px-6 py-2.5 text-sm font-bold"
                >
                  {busy ? t.vocab.importing : t.common.import}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Badge } from "@aws-amplify/ui-react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  FileText,
  Headphones,
  Mic,
  PenTool,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  buildIeltsApiPayload,
  IELTS_AI_CONVERSION_PROMPT,
  parseIeltsTestJson,
  parseIeltsTestText,
  SAMPLE_IELTS_TEXT,
  type ImportedIeltsTest,
} from "@/lib/ielts/test-importer";

const SKILL_META = {
  LISTENING: { icon: Headphones, color: "text-cyan-600 dark:text-cyan-400" },
  READING: { icon: BookOpen, color: "text-blue-600 dark:text-blue-400" },
  WRITING: { icon: PenTool, color: "text-amber-600 dark:text-amber-400" },
  SPEAKING: { icon: Mic, color: "text-emerald-600 dark:text-emerald-400" },
} as const;

export function IeltsImportModal({
  open,
  onClose,
  mode,
  onApplyToBuilder,
  onCreatedTest,
}: {
  open: boolean;
  onClose: () => void;
  mode: "create-test" | "load-into-builder";
  onApplyToBuilder?: (imported: ImportedIeltsTest, strategy: "replace" | "merge") => void;
  onCreatedTest?: (testId: string) => void;
}) {
  const { t } = useLocale();
  const [format, setFormat] = useState<"text" | "json">("text");
  const [rawText, setRawText] = useState("");
  const [strategy, setStrategy] = useState<"merge" | "replace">("merge");
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const parsed = useMemo(() => {
    if (!rawText.trim()) {
      return {
        test: null,
        errors: [],
        warnings: [],
        stats: { sectionCount: 0, groupCount: 0, questionCount: 0, answeredCount: 0 },
      };
    }
    return format === "json" ? parseIeltsTestJson(rawText) : parseIeltsTestText(rawText);
  }, [rawText, format]);

  const skillLabels: Record<string, string> = {
    LISTENING: t.ielts.skillListening,
    READING: t.ielts.skillReading,
    WRITING: t.ielts.skillWriting,
    SPEAKING: t.ielts.skillSpeaking,
  };

  async function handleCopyAiPrompt() {
    try {
      await navigator.clipboard.writeText(IELTS_AI_CONVERSION_PROMPT);
      setCopiedPrompt(true);
      setFormat("json");
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      setError(t.ielts.copyFailedError);
    }
  }

  async function handleFilePick(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    setError(null);
    if (file.name.toLowerCase().endsWith(".json") || text.trim().startsWith("{") || text.trim().startsWith("[")) {
      setFormat("json");
    } else {
      setFormat("text");
    }
  }

  function fillSample() {
    setError(null);
    if (format === "text") {
      setRawText(SAMPLE_IELTS_TEXT);
    } else {
      const sampleParsed = parseIeltsTestText(SAMPLE_IELTS_TEXT);
      if (sampleParsed.test) {
        setRawText(JSON.stringify(buildIeltsApiPayload(sampleParsed.test), null, 2));
      }
    }
  }

  const canImport = Boolean(parsed.test) && parsed.stats.questionCount > 0 && !busy;

  async function handleConfirmImport() {
    if (!parsed.test || !canImport) return;
    setError(null);

    if (mode === "load-into-builder" && onApplyToBuilder) {
      onApplyToBuilder(parsed.test, strategy);
      setRawText("");
      onClose();
      return;
    }

    setBusy(true);
    try {
      const payload = buildIeltsApiPayload(parsed.test, "DRAFT");
      const res = await fetch("/api/ielts/tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.ielts.saveTestFailed);
        return;
      }
      setRawText("");
      onCreatedTest?.(data.test.id);
    } catch {
      setError(t.ielts.saveTestFailed);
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
      aria-label={t.ielts.importModalTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vibe-card relative flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden p-0 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-vibe-border px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold tracking-tight text-vibe-ink sm:text-xl">
              {t.ielts.importModalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-vibe-sub sm:text-sm">
              {t.ielts.importModalSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-vibe-border bg-vibe-canvas text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex rounded-xl border border-vibe-border bg-vibe-canvas p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setFormat("text");
                  setError(null);
                }}
                className={`rounded-lg px-3 py-1.5 transition ${
                  format === "text"
                    ? "vibe-brand-bg text-white shadow-2xs"
                    : "text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                {t.ielts.importTabPlainText}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormat("json");
                  setError(null);
                }}
                className={`rounded-lg px-3 py-1.5 transition ${
                  format === "json"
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
                onClick={handleCopyAiPrompt}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  copiedPrompt
                    ? "border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "border-vibe-border bg-vibe-canvas text-vibe-ink hover:bg-vibe-muted"
                }`}
              >
                {copiedPrompt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedPrompt ? t.ielts.aiPromptCopied : t.ielts.copyAiPrompt}</span>
              </button>
              <button
                type="button"
                onClick={fillSample}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--vibe-secondary,#0E7490)] transition hover:bg-[var(--vibe-secondary,#0E7490)]/10"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t.ielts.trySampleBtn}
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs font-semibold text-vibe-ink transition hover:bg-vibe-muted">
                <Upload className="h-3.5 w-3.5" />
                {t.ielts.uploadFileBtn}
                <input
                  type="file"
                  accept=".txt,.md,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    void handleFilePick(f);
                  }}
                />
              </label>
            </div>
          </div>

          {/* Format Guide Hint + Builder Merge/Replace Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-border bg-vibe-canvas px-3.5 py-2.5 text-xs text-vibe-sub">
            <span className="leading-relaxed">
              {format === "text" ? t.ielts.plainTextHint : t.ielts.jsonImportHint}
            </span>
            {mode === "load-into-builder" && (
              <div className="inline-flex shrink-0 rounded-lg border border-vibe-border bg-vibe-surface p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setStrategy("merge")}
                  className={`rounded-md px-2.5 py-1 transition ${
                    strategy === "merge"
                      ? "bg-[var(--vibe-secondary,#0E7490)] text-white"
                      : "text-vibe-sub hover:text-vibe-ink"
                  }`}
                >
                  {t.ielts.mergeSkillsOption}
                </button>
                <button
                  type="button"
                  onClick={() => setStrategy("replace")}
                  className={`rounded-md px-2.5 py-1 transition ${
                    strategy === "replace"
                      ? "bg-[var(--vibe-secondary,#0E7490)] text-white"
                      : "text-vibe-sub hover:text-vibe-ink"
                  }`}
                >
                  {t.ielts.replaceAllOption}
                </button>
              </div>
            )}
          </div>

          {/* Side-by-Side Workspace */}
          <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
            <textarea
              rows={13}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setError(null);
              }}
              placeholder={
                format === "text"
                  ? "Title: Cambridge 19 Test 1\nModule: Academic\n\n# Reading\n## Passage 1\nPaste passage text here...\n\n### Questions 1-3 (TFNG)\n1. Statement one.\n2. Statement two.\n\nAnswers:\n1. TRUE\n2. FALSE"
                  : '{"title":"Cambridge 19 Test 1","module":"ACADEMIC","sections":[...]}'
              }
              className="min-h-[280px] w-full rounded-xl border border-vibe-border-strong bg-vibe-canvas p-3.5 font-mono text-xs leading-relaxed text-vibe-ink placeholder:text-vibe-dim focus:border-[var(--vibe-secondary,#0E7490)] focus:outline-none"
            />

            <div className="flex min-h-[280px] max-h-[340px] flex-col rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
              <div className="mb-2.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                <span>{t.ielts.importPreviewTitle}</span>
                {parsed.stats.questionCount > 0 && (
                  <span className="font-mono">
                    {parsed.stats.sectionCount} {t.ielts.skillsUnit} · {parsed.stats.questionCount}{" "}
                    {t.ielts.itemsUnit}
                  </span>
                )}
              </div>

              {!parsed.test ? (
                <div className="flex flex-1 flex-col items-center justify-center px-4 text-center">
                  <FileText className="mb-2 h-6 w-6 text-vibe-dim opacity-60" />
                  <p className="text-xs font-semibold text-vibe-sub">
                    {t.ielts.importPreviewEmptyTitle}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-vibe-dim">
                    {t.ielts.importPreviewEmptyDesc}
                  </p>
                </div>
              ) : (
                <div className="flex-1 space-y-2.5 overflow-y-auto pr-0.5">
                  <div className="rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-vibe-ink">
                        {parsed.test.title}
                      </span>
                      <Badge size="small" variation="info">
                        {parsed.test.module === "ACADEMIC"
                          ? t.ielts.academicModule
                          : t.ielts.generalModule}
                      </Badge>
                    </div>
                    {parsed.test.description && (
                      <p className="mt-1 text-[11px] text-vibe-sub">{parsed.test.description}</p>
                    )}
                  </div>

                  {parsed.test.sections.map((sec) => {
                    const meta = SKILL_META[sec.skill];
                    const Icon = meta.icon;
                    const qTotal = sec.groups.reduce((sum, g) => sum + g.questions.length, 0);
                    return (
                      <div
                        key={sec.skill}
                        className="space-y-1.5 rounded-lg border border-vibe-border/80 bg-vibe-surface px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-bold text-vibe-ink">
                            <Icon className={`h-3.5 w-3.5 ${meta.color}`} />
                            <span>{skillLabels[sec.skill]}</span>
                          </div>
                          <span className="font-mono text-[11px] text-vibe-sub">
                            {sec.durationMin} {t.ielts.minsUnit} · {qTotal} {t.ielts.itemsUnit}
                          </span>
                        </div>
                        <div className="space-y-1 pl-5">
                          {sec.groups.map((g, gi) => (
                            <div
                              key={gi}
                              className="flex items-center justify-between gap-2 text-[11px] text-vibe-sub"
                            >
                              <span className="truncate">{g.title}</span>
                              <span className="shrink-0 font-mono text-vibe-dim">
                                {g.questions.length} {t.ielts.itemsUnit}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  {parsed.warnings.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
                      {parsed.warnings.slice(0, 5).map((w, i) => (
                        <div key={i} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {error && <Alert variation="error">{error}</Alert>}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vibe-border bg-vibe-surface px-5 py-3.5 sm:px-6">
          <div className="text-xs font-semibold sm:text-sm">
            {!rawText.trim() ? (
              <span className="text-vibe-dim">{t.ielts.nothingPastedYet}</span>
            ) : parsed.test ? (
              <span className="text-emerald-700 dark:text-emerald-400">
                {parsed.stats.sectionCount} {t.ielts.skillsUnit} · {parsed.stats.questionCount}{" "}
                {t.ielts.itemsUnit} ({parsed.stats.answeredCount} {t.ielts.answersMatchedLabel})
              </span>
            ) : (
              <span className="text-rose-600 dark:text-rose-400">
                {parsed.errors[0] ?? t.ielts.importParseError}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={onClose} className="vibe-btn-secondary">
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={!canImport}
              onClick={handleConfirmImport}
              className="vibe-btn-primary"
            >
              {busy
                ? t.ielts.importingTestBtn
                : mode === "create-test"
                  ? t.ielts.importAndOpenBtn
                  : t.ielts.loadIntoBuilderBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

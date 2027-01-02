"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Alert, Badge } from "@aws-amplify/ui-react";
import {
  AlertCircle,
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
} from "lucide-react";
import { ModalDialog } from "@/components/ui";
import {
  AudienceSelector,
  type AudienceClassroomOption,
  type AudienceStudentOption,
} from "@/components/ui/AudienceSelector";
import type { AudienceScope } from "@/lib/auth/audience-types";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import {
  IELTS_BUILDER_LIMITS,
  OPTIONAL_WORD_BANK_TYPES,
  hasEditableOptionBank,
} from "@/lib/ielts/builder-readiness";
import {
  buildIeltsApiPayload,
  IELTS_AI_CONVERSION_PROMPT,
  parseIeltsTestJson,
  parseIeltsTestText,
  SAMPLE_IELTS_TEXT,
  type ImportedIeltsTest,
} from "@/lib/ielts/test-importer";

const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;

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
  classrooms = [],
  students = [],
  onApplyToBuilder,
  onCreatedTest,
}: {
  open: boolean;
  onClose: () => void;
  mode: "create-test" | "load-into-builder";
  classrooms?: AudienceClassroomOption[];
  students?: AudienceStudentOption[];
  onApplyToBuilder?: (imported: ImportedIeltsTest, strategy: "replace" | "merge") => void;
  onCreatedTest?: (testId: string) => void;
}) {
  const { t, locale } = useLocale();
  const titleInputId = useId();
  const descriptionInputId = useId();
  const [format, setFormat] = useState<"text" | "json">("text");
  const [rawText, setRawText] = useState("");
  const [strategy, setStrategy] = useState<"merge" | "replace">("merge");
  const [titleOverride, setTitleOverride] = useState("");
  const [descriptionOverride, setDescriptionOverride] = useState("");
  const [moduleOverride, setModuleOverride] = useState<"ACADEMIC" | "GENERAL_TRAINING" | null>(null);
  const [initialStatus, setInitialStatus] = useState<"DRAFT" | "PUBLISHED">("DRAFT");
  const [audienceScope, setAudienceScope] = useState<AudienceScope>("ALL");
  const [audienceClassroomId, setAudienceClassroomId] = useState(classrooms[0]?.id ?? "");
  const [audienceStudentId, setAudienceStudentId] = useState(students[0]?.id ?? "");
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showAllWarnings, setShowAllWarnings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) {
      setError(null);
      setCopiedPrompt(false);
      setShowAllWarnings(false);
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  const parsed = useMemo(() => {
    if (!rawText.trim()) {
      return {
        test: null,
        errors: [],
        warnings: [],
        stats: { sectionCount: 0, groupCount: 0, questionCount: 0, answeredCount: 0 },
      };
    }
    return format === "json"
      ? parseIeltsTestJson(rawText, locale)
      : parseIeltsTestText(rawText, locale);
  }, [rawText, format, locale]);

  const skillLabels = useMemo<Record<string, string>>(
    () => ({
      LISTENING: t.ielts.skillListening,
      READING: t.ielts.skillReading,
      WRITING: t.ielts.skillWriting,
      SPEAKING: t.ielts.skillSpeaking,
    }),
    [
      t.ielts.skillListening,
      t.ielts.skillReading,
      t.ielts.skillWriting,
      t.ielts.skillSpeaking,
    ],
  );

  const effectiveTitle = titleOverride.trim() || parsed.test?.title?.trim() || "";
  const effectiveDescription =
    descriptionOverride.trim() || parsed.test?.description?.trim() || "";
  const effectiveModule: "ACADEMIC" | "GENERAL_TRAINING" =
    moduleOverride ?? parsed.test?.module ?? "ACADEMIC";

  const createValidationError = useMemo<string | null>(() => {
    if (!parsed.test) return null;
    if (parsed.errors.length > 0) {
      return parsed.errors[0];
    }
    if (mode !== "create-test") return null;

    if (effectiveTitle.length < IELTS_BUILDER_LIMITS.titleMin) {
      return t.ielts.titleMinLengthError;
    }
    if (effectiveTitle.length > IELTS_BUILDER_LIMITS.titleMax) {
      return `${t.ielts.testTitleLabel}: ${effectiveTitle.length}/${IELTS_BUILDER_LIMITS.titleMax}`;
    }
    if (effectiveDescription.length > IELTS_BUILDER_LIMITS.descriptionMax) {
      return `${t.ielts.descriptionLabel}: ${effectiveDescription.length}/${IELTS_BUILDER_LIMITS.descriptionMax}`;
    }
    if (audienceScope === "CLASSROOM" && !audienceClassroomId) {
      return t.audience.selectClassroomError;
    }
    if (audienceScope === "DIRECT_STUDENT" && !audienceStudentId) {
      return t.audience.selectStudentError;
    }

    const qPrefix = locale === "vi" ? `${t.ielts.questionUnit} ` : "Q";
    for (const sec of parsed.test.sections) {
      if (sec.groups.length > IELTS_BUILDER_LIMITS.maxGroupsPerSection) {
        return `${skillLabels[sec.skill] ?? sec.skill}: ${sec.groups.length}/${IELTS_BUILDER_LIMITS.maxGroupsPerSection}`;
      }
      if ((sec.transcript ?? "").length > IELTS_BUILDER_LIMITS.transcriptMax) {
        return `${skillLabels[sec.skill] ?? sec.skill}: ${t.ielts.transcriptToggleLabel}`;
      }
      for (const grp of sec.groups) {
        if (grp.questions.length > IELTS_BUILDER_LIMITS.maxQuestionsPerGroup) {
          return `${skillLabels[sec.skill] ?? sec.skill}: ${grp.questions.length}/${IELTS_BUILDER_LIMITS.maxQuestionsPerGroup}`;
        }
        for (let qi = 0; qi < grp.questions.length; qi++) {
          const q = grp.questions[qi];
          if (!hasEditableOptionBank(q.type, q.options)) continue;
          const validOpts = q.options
            .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
            .filter((o) => o.key && o.label);
          const uniqueKeys = new Set(validOpts.map((o) => o.key.toLowerCase()));
          if (validOpts.length < 2 || uniqueKeys.size !== validOpts.length) {
            const qNum = q.questionNumber || qi + 1;
            const errMsg = OPTIONAL_WORD_BANK_TYPES.has(q.type)
              ? t.ielts.optionalBankValidationError
              : t.ielts.optionsValidationError;
            return `${skillLabels[sec.skill] ?? sec.skill} · ${qPrefix}${qNum}: ${errMsg}`;
          }
        }
      }
    }
    return null;
  }, [
    mode,
    parsed.test,
    parsed.errors,
    effectiveTitle,
    effectiveDescription,
    audienceScope,
    audienceClassroomId,
    audienceStudentId,
    skillLabels,
    locale,
    t.audience.selectClassroomError,
    t.audience.selectStudentError,
    t.ielts.descriptionLabel,
    t.ielts.optionsValidationError,
    t.ielts.optionalBankValidationError,
    t.ielts.titleMinLengthError,
    t.ielts.testTitleLabel,
    t.ielts.questionUnit,
    t.ielts.transcriptToggleLabel,
  ]);

  async function handleCopyAiPrompt() {
    try {
      await navigator.clipboard.writeText(IELTS_AI_CONVERSION_PROMPT);
      setCopiedPrompt(true);
      // Only auto-switch to JSON tab if textarea is currently empty so pasted plain text isn't clobbered
      if (!rawText.trim()) {
        setFormat("json");
      }
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        setCopiedPrompt(false);
        copiedTimerRef.current = null;
      }, 2500);
    } catch {
      setError(t.ielts.copyFailedError);
    }
  }

  async function handleFilePick(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setError(t.materials.fileTooLarge.replace("{max}", "2"));
      return;
    }
    try {
      const text = (await file.text()).replace(/^\uFEFF/, "");
      setRawText(text);
      setError(null);
      setShowAllWarnings(false);
      if (
        file.name.toLowerCase().endsWith(".json") ||
        text.trim().startsWith("{") ||
        text.trim().startsWith("[")
      ) {
        setFormat("json");
      } else {
        setFormat("text");
      }
    } catch {
      setError(t.ielts.importParseError);
    }
  }

  function fillSample() {
    setError(null);
    setShowAllWarnings(false);
    if (format === "text") {
      setRawText(SAMPLE_IELTS_TEXT);
    } else {
      const sampleParsed = parseIeltsTestText(SAMPLE_IELTS_TEXT, locale);
      if (sampleParsed.test) {
        setRawText(JSON.stringify(buildIeltsApiPayload(sampleParsed.test), null, 2));
      }
    }
  }

  const canImport =
    Boolean(parsed.test) &&
    parsed.errors.length === 0 &&
    parsed.stats.questionCount > 0 &&
    !busy &&
    !createValidationError;

  async function handleConfirmImport() {
    if (!parsed.test || busy) return;
    setError(null);
    if (parsed.errors.length > 0) {
      setError(parsed.errors[0]);
      return;
    }
    if (createValidationError) {
      setError(createValidationError);
      return;
    }
    if (!canImport) return;

    if (mode === "load-into-builder" && onApplyToBuilder) {
      onApplyToBuilder(parsed.test, strategy);
      setRawText("");
      onClose();
      return;
    }

    setBusy(true);
    try {
      const mergedTest: ImportedIeltsTest = {
        ...parsed.test,
        title: effectiveTitle,
        description: effectiveDescription,
        module: effectiveModule,
      };
      const payload = {
        ...buildIeltsApiPayload(mergedTest, initialStatus),
        audienceScope,
        audienceClassroomId: audienceScope === "CLASSROOM" ? audienceClassroomId || null : null,
        audienceStudentId: audienceScope === "DIRECT_STUDENT" ? audienceStudentId || null : null,
      };
      const res = await fetch("/api/ielts/tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.test?.id) {
        setError(data?.error ?? t.ielts.saveTestFailed);
        return;
      }
      setRawText("");
      setTitleOverride("");
      setDescriptionOverride("");
      setModuleOverride(null);
      setInitialStatus("DRAFT");
      setAudienceScope("ALL");
      setAudienceClassroomId(classrooms[0]?.id ?? "");
      setAudienceStudentId(students[0]?.id ?? "");
      onCreatedTest?.(data.test.id);
    } catch {
      setError(t.ielts.saveTestFailed);
    } finally {
      setBusy(false);
    }
  }

  const visibleWarnings = showAllWarnings ? parsed.warnings : parsed.warnings.slice(0, 5);
  const hiddenWarningCount = Math.max(0, parsed.warnings.length - visibleWarnings.length);

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={t.ielts.importModalTitle}
      subtitle={t.ielts.importModalSubtitle}
      size="xl"
    >
      <div className="space-y-4">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div
            className="vibe-segmented"
            role="tablist"
            aria-label={t.ielts.importModalTitle}
            onKeyDown={(e) =>
              handleTabListKeyDown(e, ["text", "json"] as const, format, (next) => {
                setFormat(next);
                setError(null);
              })
            }
          >
            <button
              type="button"
              role="tab"
              aria-selected={format === "text"}
              tabIndex={format === "text" ? 0 : -1}
              onClick={() => {
                setFormat("text");
                setError(null);
              }}
              className={`vibe-segmented-btn ${
                format === "text" ? "vibe-segmented-btn-active" : ""
              }`}
            >
              {t.ielts.importTabPlainText}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={format === "json"}
              tabIndex={format === "json" ? 0 : -1}
              onClick={() => {
                setFormat("json");
                setError(null);
              }}
              className={`vibe-segmented-btn ${
                format === "json" ? "vibe-segmented-btn-active" : ""
              }`}
            >
              JSON
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAiPrompt}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              {copiedPrompt ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedPrompt ? t.ielts.aiPromptCopied : t.ielts.copyAiPrompt}</span>
            </button>
            <button
              type="button"
              onClick={fillSample}
              className="vibe-btn-ghost vibe-btn-sm text-vibe-secondary"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t.ielts.trySampleBtn}
            </button>
            <label className="vibe-btn-secondary vibe-btn-sm cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              {t.ielts.uploadFileBtn}
              <input
                type="file"
                accept=".txt,.md,.json"
                disabled={busy}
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

        {/* New-Test Metadata & Audience Settings */}
        {mode === "create-test" && (
          <div className="space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-bold text-vibe-ink">
                {t.ielts.importDetailsHeading}
              </span>
              <span className="text-[11px] text-vibe-dim">
                {t.ielts.importAutoFillHint}
              </span>
            </div>
            <div className="grid grid-cols-1 items-end gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
              <div className="min-w-0">
                <label
                  htmlFor={titleInputId}
                  className="mb-1 block text-xs font-semibold text-vibe-sub"
                >
                  {t.ielts.testTitleLabel}
                </label>
                <input
                  id={titleInputId}
                  type="text"
                  maxLength={IELTS_BUILDER_LIMITS.titleMax}
                  value={titleOverride}
                  onChange={(e) => {
                    setTitleOverride(e.target.value);
                    setError(null);
                  }}
                  placeholder={parsed.test?.title || t.ielts.testTitlePh}
                  className="vibe-input vibe-input-sm"
                />
              </div>
              <div className="min-w-0">
                <span className="mb-1 block text-xs font-semibold text-vibe-sub">
                  {t.ielts.moduleLabel}
                </span>
                <div
                  className="vibe-segmented"
                  role="group"
                  aria-label={t.ielts.moduleLabel}
                >
                  <button
                    type="button"
                    aria-pressed={effectiveModule === "ACADEMIC"}
                    onClick={() => {
                      setModuleOverride("ACADEMIC");
                      setError(null);
                    }}
                    className={`vibe-segmented-btn ${
                      effectiveModule === "ACADEMIC" ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    {t.ielts.academicModule}
                  </button>
                  <button
                    type="button"
                    aria-pressed={effectiveModule === "GENERAL_TRAINING"}
                    onClick={() => {
                      setModuleOverride("GENERAL_TRAINING");
                      setError(null);
                    }}
                    className={`vibe-segmented-btn ${
                      effectiveModule === "GENERAL_TRAINING" ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    {t.ielts.generalModule}
                  </button>
                </div>
              </div>
              <div className="min-w-0">
                <span className="mb-1 block text-xs font-semibold text-vibe-sub">
                  {t.ielts.importStatusLabel}
                </span>
                <div
                  className="vibe-segmented"
                  role="group"
                  aria-label={t.ielts.importStatusLabel}
                >
                  <button
                    type="button"
                    aria-pressed={initialStatus === "DRAFT"}
                    onClick={() => {
                      setInitialStatus("DRAFT");
                      setError(null);
                    }}
                    className={`vibe-segmented-btn ${
                      initialStatus === "DRAFT" ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    {t.ielts.draftBadge}
                  </button>
                  <button
                    type="button"
                    aria-pressed={initialStatus === "PUBLISHED"}
                    onClick={() => {
                      setInitialStatus("PUBLISHED");
                      setError(null);
                    }}
                    className={`vibe-segmented-btn ${
                      initialStatus === "PUBLISHED" ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    {t.ielts.publishedBadge}
                  </button>
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <label
                htmlFor={descriptionInputId}
                className="mb-1 block text-xs font-semibold text-vibe-sub"
              >
                {t.ielts.descriptionLabel}
              </label>
              <input
                id={descriptionInputId}
                type="text"
                maxLength={IELTS_BUILDER_LIMITS.descriptionMax}
                value={descriptionOverride}
                onChange={(e) => {
                  setDescriptionOverride(e.target.value);
                  setError(null);
                }}
                placeholder={parsed.test?.description || undefined}
                className="vibe-input vibe-input-sm"
              />
            </div>

            <AudienceSelector
              scope={audienceScope}
              classroomId={audienceClassroomId}
              studentId={audienceStudentId}
              classrooms={classrooms}
              students={students}
              onScopeChange={(val) => {
                setAudienceScope(val);
                setError(null);
              }}
              onClassroomChange={(val) => {
                setAudienceClassroomId(val);
                setError(null);
              }}
              onStudentChange={(val) => {
                setAudienceStudentId(val);
                setError(null);
              }}
            />
          </div>
        )}

        {/* Format Guide Hint + Builder Merge/Replace Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-border bg-vibe-canvas px-3.5 py-2.5 text-xs text-vibe-sub">
          <span className="leading-relaxed">
            {format === "text" ? t.ielts.plainTextHint : t.ielts.jsonImportHint}
          </span>
          {mode === "load-into-builder" && (
            <div
              className="vibe-segmented shrink-0"
              role="group"
              aria-label={`${t.ielts.mergeSkillsOption} / ${t.ielts.replaceAllOption}`}
            >
              <button
                type="button"
                aria-pressed={strategy === "merge"}
                onClick={() => setStrategy("merge")}
                className={`vibe-segmented-btn ${
                  strategy === "merge" ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {t.ielts.mergeSkillsOption}
              </button>
              <button
                type="button"
                aria-pressed={strategy === "replace"}
                onClick={() => setStrategy("replace")}
                className={`vibe-segmented-btn ${
                  strategy === "replace" ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {t.ielts.replaceAllOption}
              </button>
            </div>
          )}
        </div>

        {/* Side-by-Side Workspace */}
        <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr] [&>*]:min-w-0">
          <textarea
            rows={13}
            aria-label={t.ielts.importModalTitle}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setError(null);
              setShowAllWarnings(false);
            }}
            placeholder={
              format === "text"
                ? "Title: Cambridge 19 Test 1\nModule: Academic\n\n# Reading\n## Passage 1\nPaste passage text here...\n\n### Questions 1-3 (TFNG)\n1. Statement one.\n2. Statement two.\n\nAnswers:\n1. TRUE\n2. FALSE"
                : '{"title":"Cambridge 19 Test 1","module":"ACADEMIC","sections":[...]}'
            }
            className="vibe-textarea min-h-[280px] p-3.5 font-mono text-xs leading-relaxed"
          />

          <div className="flex min-h-[280px] max-h-[340px] flex-col rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
            <div className="mb-2.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
              <span>{t.ielts.importPreviewTitle}</span>
              {parsed.stats.questionCount > 0 && (
                <span className="font-tabular">
                  {parsed.stats.sectionCount}{" "}
                  {pickCountUnit(
                    parsed.stats.sectionCount,
                    t.ielts.skillUnitSingular,
                    t.ielts.skillsUnit,
                    locale,
                  )}{" "}
                  · {parsed.stats.questionCount}{" "}
                  {pickCountUnit(
                    parsed.stats.questionCount,
                    t.ielts.itemUnitSingular,
                    t.ielts.itemsUnit,
                    locale,
                  )}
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
                {parsed.errors.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-rose-300/80 bg-rose-50/80 px-3 py-2 text-[11px] text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
                    {parsed.errors.map((errMsg, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>{errMsg}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-vibe-ink">
                      {mode === "create-test" ? effectiveTitle : parsed.test.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {mode === "create-test" && (
                        <Badge
                          size="small"
                          variation={initialStatus === "PUBLISHED" ? "success" : "warning"}
                        >
                          {initialStatus === "PUBLISHED"
                            ? t.ielts.publishedBadge
                            : t.ielts.draftBadge}
                        </Badge>
                      )}
                      <Badge size="small" variation="info">
                        {(mode === "create-test" ? effectiveModule : parsed.test.module) ===
                        "ACADEMIC"
                          ? t.ielts.academicModule
                          : t.ielts.generalModule}
                      </Badge>
                    </div>
                  </div>
                  {(mode === "create-test" ? effectiveDescription : parsed.test.description) && (
                    <p className="mt-1 text-[11px] text-vibe-sub">
                      {mode === "create-test" ? effectiveDescription : parsed.test.description}
                    </p>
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
                        <span className="font-tabular text-[11px] text-vibe-sub">
                          {sec.durationMin}{" "}
                          {pickCountUnit(
                            sec.durationMin,
                            t.ielts.minUnitSingular,
                            t.ielts.minsUnit,
                            locale,
                          )}{" "}
                          · {qTotal}{" "}
                          {pickCountUnit(
                            qTotal,
                            t.ielts.itemUnitSingular,
                            t.ielts.itemsUnit,
                            locale,
                          )}
                        </span>
                      </div>
                      <div className="space-y-1 pl-5">
                        {sec.groups.map((g, gi) => (
                          <div
                            key={gi}
                            className="flex items-center justify-between gap-2 text-[11px] text-vibe-sub"
                          >
                            <span className="truncate">{g.title}</span>
                            <span className="shrink-0 font-tabular text-vibe-dim">
                              {g.questions.length}{" "}
                              {pickCountUnit(
                                g.questions.length,
                                t.ielts.itemUnitSingular,
                                t.ielts.itemsUnit,
                                locale,
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}

                {parsed.warnings.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
                    {visibleWarnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>{w}</span>
                      </div>
                    ))}
                    {hiddenWarningCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAllWarnings(true)}
                        className="mt-1 inline-flex min-h-[40px] items-center font-semibold underline hover:opacity-80 sm:min-h-0"
                      >
                        {t.ielts.moreWarningsHint.replace(
                          "{count}",
                          String(hiddenWarningCount),
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {error && <Alert variation="error">{error}</Alert>}

        {/* Footer */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-vibe-border pt-4">
          <div className="text-xs font-semibold sm:text-sm">
            {!rawText.trim() ? (
              <span className="text-vibe-dim">{t.ielts.nothingPastedYet}</span>
            ) : parsed.errors.length > 0 ? (
              <span className="text-rose-600 dark:text-rose-400">{parsed.errors[0]}</span>
            ) : parsed.test && createValidationError ? (
              <span className="text-rose-600 dark:text-rose-400">{createValidationError}</span>
            ) : parsed.test ? (
              <span className="font-tabular text-emerald-700 dark:text-emerald-400">
                {parsed.stats.sectionCount}{" "}
                {pickCountUnit(
                  parsed.stats.sectionCount,
                  t.ielts.skillUnitSingular,
                  t.ielts.skillsUnit,
                  locale,
                )}{" "}
                · {parsed.stats.questionCount}{" "}
                {pickCountUnit(
                  parsed.stats.questionCount,
                  t.ielts.itemUnitSingular,
                  t.ielts.itemsUnit,
                  locale,
                )}{" "}
                ({parsed.stats.answeredCount} {t.ielts.answersMatchedLabel})
              </span>
            ) : (
              <span className="text-rose-600 dark:text-rose-400">
                {t.ielts.importParseError}
              </span>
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
    </ModalDialog>
  );
}

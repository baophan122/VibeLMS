"use client";

import { useEffect, useMemo, useState } from "react";
import { Button, Card, Flex, Heading, Text, TextAreaField, TextField } from "@aws-amplify/ui-react";
import { FileEdit, RotateCcw, Save } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { Locale } from "@/lib/i18n/messages";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import {
  DEFAULT_EMAIL_TEMPLATES,
  interpolateEmailVars,
  resolveEmailTemplates,
  type EmailTemplateCopy,
  type EmailTemplateKey,
  type EmailTemplatesConfig,
} from "@/lib/email/template-overrides";

const SAMPLE_VARS = {
  name: "Alex Nguyen",
  code: "482915",
  link: "https://example.com/verify-email",
};

const TEMPLATE_TABS: readonly EmailTemplateKey[] = ["verify", "reset"];

export function EmailTemplatesEditor({
  initialTemplatesJson,
  brandName,
  primaryColor,
  saving,
  onSave,
  onDirtyChange,
}: {
  initialTemplatesJson: string;
  brandName: string;
  primaryColor: string;
  saving: boolean;
  onSave: (templatesJson: string) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t, locale } = useLocale();
  const baselineJson = useMemo(
    () => JSON.stringify(resolveEmailTemplates(initialTemplatesJson)),
    [initialTemplatesJson],
  );
  const [templates, setTemplates] = useState<EmailTemplatesConfig>(() =>
    resolveEmailTemplates(initialTemplatesJson),
  );
  const [activeKey, setActiveKey] = useState<EmailTemplateKey>("verify");
  const [activeLang, setActiveLang] = useState<Locale>(locale);
  const [lastFocusedField, setLastFocusedField] = useState<keyof EmailTemplateCopy>("intro");

  useEffect(() => {
    setTemplates(resolveEmailTemplates(initialTemplatesJson));
  }, [initialTemplatesJson]);

  const isDirty = useMemo(
    () => JSON.stringify(templates) !== baselineJson,
    [templates, baselineJson],
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const current = templates[activeKey][activeLang];

  function updateField<K extends keyof EmailTemplateCopy>(field: K, value: string) {
    setTemplates((prev) => ({
      ...prev,
      [activeKey]: {
        ...prev[activeKey],
        [activeLang]: {
          ...prev[activeKey][activeLang],
          [field]: value,
        },
      },
    }));
  }

  function insertVariable(token: string) {
    const prevVal = current[lastFocusedField] ?? "";
    const sep = prevVal.length > 0 && !/\s$/.test(prevVal) ? " " : "";
    updateField(lastFocusedField, `${prevVal}${sep}${token}`);
  }

  function resetCurrent() {
    setTemplates((prev) => ({
      ...prev,
      [activeKey]: {
        ...prev[activeKey],
        [activeLang]: { ...DEFAULT_EMAIL_TEMPLATES[activeKey][activeLang] },
      },
    }));
  }

  const preview = useMemo(() => {
    const vars = { ...SAMPLE_VARS, brandName: brandName || "VibeLMS" };
    return {
      subject: interpolateEmailVars(current.subject, vars),
      title: interpolateEmailVars(current.title, vars),
      introParagraphs: interpolateEmailVars(current.intro, vars)
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
      buttonLabel: interpolateEmailVars(current.buttonLabel, vars),
      expiryNote: interpolateEmailVars(current.expiryNote, vars),
      footer: interpolateEmailVars(current.footer, vars),
    };
  }, [current, brandName]);

  const placeholders =
    activeKey === "verify"
      ? ["{{name}}", "{{brandName}}", "{{code}}"]
      : ["{{name}}", "{{brandName}}"];

  return (
    <Card variation="outlined" padding="1.5rem">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FileEdit className="h-4 w-4 text-vibe-secondary" />
            <Heading level={5} className="font-bold">
              {t.admin.emailTemplatesTitle}
            </Heading>
          </div>
          <Text fontSize="0.8rem" variation="secondary" className="mt-0.5 block">
            {t.admin.emailTemplatesSub}
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Template Selector */}
          <div
            role="tablist"
            aria-label={t.admin.emailTemplatesTitle}
            onKeyDown={(e) =>
              handleTabListKeyDown(e, TEMPLATE_TABS, activeKey, setActiveKey)
            }
            className="vibe-segmented"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeKey === "verify"}
              tabIndex={activeKey === "verify" ? 0 : -1}
              onClick={() => setActiveKey("verify")}
              className={`vibe-segmented-btn ${activeKey === "verify" ? "vibe-segmented-btn-active" : ""}`}
            >
              {t.admin.templateVerifyTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeKey === "reset"}
              tabIndex={activeKey === "reset" ? 0 : -1}
              onClick={() => setActiveKey("reset")}
              className={`vibe-segmented-btn ${activeKey === "reset" ? "vibe-segmented-btn-active" : ""}`}
            >
              {t.admin.templateResetTab}
            </button>
          </div>

          {/* Language Selector */}
          <div
            role="group"
            aria-label={t.nav.languageLabel}
            className="vibe-segmented"
          >
            {(["en", "vi"] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                aria-pressed={activeLang === lang}
                onClick={() => setActiveLang(lang)}
                className={`vibe-segmented-btn uppercase ${activeLang === lang ? "vibe-segmented-btn-active" : ""}`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Editor Fields */}
        <div className="space-y-3.5 lg:col-span-3">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs">
            <span className="font-semibold text-vibe-sub">{t.admin.insertVariableLabel}:</span>
            {placeholders.map((ph) => (
              <button
                key={ph}
                type="button"
                onClick={() => insertVariable(ph)}
                className="vibe-pill font-mono text-vibe-brand"
              >
                {ph}
              </button>
            ))}
          </div>

          <TextField
            label={t.admin.emailFieldSubject}
            maxLength={160}
            value={current.subject}
            onFocus={() => setLastFocusedField("subject")}
            onChange={(e) => updateField("subject", e.target.value)}
          />
          <div className="grid items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
            <TextField
              label={t.admin.emailFieldTitle}
              maxLength={120}
              value={current.title}
              onFocus={() => setLastFocusedField("title")}
              onChange={(e) => updateField("title", e.target.value)}
            />
            <TextField
              label={t.admin.emailFieldButton}
              maxLength={60}
              value={current.buttonLabel}
              onFocus={() => setLastFocusedField("buttonLabel")}
              onChange={(e) => updateField("buttonLabel", e.target.value)}
            />
          </div>
          <TextAreaField
            label={t.admin.emailFieldBody}
            rows={4}
            maxLength={1200}
            value={current.intro}
            onFocus={() => setLastFocusedField("intro")}
            onChange={(e) => updateField("intro", e.target.value)}
          />
          <div className="grid items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
            <TextField
              label={t.admin.emailFieldExpiry}
              maxLength={240}
              value={current.expiryNote}
              onFocus={() => setLastFocusedField("expiryNote")}
              onChange={(e) => updateField("expiryNote", e.target.value)}
            />
            <TextField
              label={t.admin.emailFieldFooter}
              maxLength={300}
              enterKeyHint="send"
              value={current.footer}
              onFocus={() => setLastFocusedField("footer")}
              onChange={(e) => updateField("footer", e.target.value)}
            />
          </div>

          <Flex justifyContent="space-between" wrap="wrap" gap="0.75rem" paddingTop="0.25rem">
            <Button type="button" onClick={resetCurrent} isDisabled={saving}>
              <RotateCcw className="mr-1.5 h-4 w-4" />
              {t.admin.resetTemplateBtn}
            </Button>
            <Button
              type="button"
              variation="primary"
              isLoading={saving}
              onClick={() => onSave(JSON.stringify(templates))}
            >
              <Save className="mr-1.5 h-4 w-4" />
              {t.admin.saveEmailTemplatesBtn}
            </Button>
          </Flex>
        </div>

        {/* Live Visual Preview */}
        <div className="lg:col-span-2">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-vibe-sub">
            {t.admin.emailPreviewLabel}
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-3 text-slate-900 shadow-xs">
            <div className="mb-2 rounded-lg bg-white px-3 py-1.5 text-[11px] text-slate-600 shadow-2xs">
              <span className="font-bold text-slate-800">{t.admin.emailFieldSubject}:</span>{" "}
              <span className="break-words">{preview.subject}</span>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div
                className="px-4 py-3 text-sm font-extrabold text-white"
                style={{ backgroundColor: primaryColor || "#1D4E89" }}
              >
                {brandName || "VibeLMS"}
              </div>
              <div className="space-y-3 p-4 text-xs leading-relaxed text-slate-700">
                <div className="text-base font-extrabold text-slate-900">{preview.title}</div>
                {preview.introParagraphs.map((para, idx) => (
                  <p key={idx} className="whitespace-pre-line break-words">
                    {para}
                  </p>
                ))}
                <div>
                  <span
                    className="inline-block rounded-lg px-4 py-2 text-xs font-bold text-white"
                    style={{ backgroundColor: primaryColor || "#1D4E89" }}
                  >
                    {preview.buttonLabel}
                  </span>
                </div>
                {activeKey === "verify" && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-center">
                    <div className="text-[10px] text-slate-500">
                      {activeLang === "vi" ? "Hoặc nhập mã xác nhận:" : "Or enter this verification code:"}
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-extrabold tracking-[0.25em] text-slate-900">
                      {SAMPLE_VARS.code}
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-slate-500">{preview.expiryNote}</p>
              </div>
              <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-500">
                {preview.footer}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

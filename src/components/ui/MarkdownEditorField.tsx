"use client";

import { useRef, useState } from "react";
import {
  Bold,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Table2,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  applyMarkdownAction,
  type MarkdownToolbarAction,
} from "@/lib/markdown/parse-markdown";
import { MarkdownContent } from "@/components/ui/MarkdownContent";

export function MarkdownEditorField({
  id,
  label,
  value,
  onChange,
  rows = 5,
  maxLength,
  placeholder,
  compact = false,
  showBlankButton = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
  compact?: boolean;
  showBlankButton?: boolean;
}) {
  const { t } = useLocale();
  const [tab, setTab] = useState<"write" | "preview">("write");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  function runAction(action: MarkdownToolbarAction) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const res = applyMarkdownAction(value, start, end, action);
    const bounded =
      typeof maxLength === "number" && res.value.length > maxLength
        ? res.value.slice(0, maxLength)
        : res.value;
    onChange(bounded);
    window.requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      const s = Math.min(res.selectionStart, bounded.length);
      const e = Math.min(res.selectionEnd, bounded.length);
      target.setSelectionRange(s, e);
    });
  }

  const toolbarButtons: Array<{
    action: MarkdownToolbarAction;
    label: string;
    icon: typeof Bold;
    show: boolean;
  }> = [
    { action: "bold", label: t.common.mdBold, icon: Bold, show: true },
    { action: "italic", label: t.common.mdItalic, icon: Italic, show: true },
    { action: "heading", label: t.common.mdHeading, icon: Heading2, show: !compact },
    { action: "bullet", label: t.common.mdBulletList, icon: List, show: true },
    { action: "numbered", label: t.common.mdNumberedList, icon: ListOrdered, show: !compact },
    { action: "table", label: t.common.mdInsertTable, icon: Table2, show: !compact },
    { action: "quote", label: t.common.mdQuote, icon: Quote, show: !compact },
    { action: "blank", label: t.common.mdInsertBlank, icon: Minus, show: showBlankButton },
  ];

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-semibold text-vibe-sub">
          {label}
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          {tab === "write" && (
            <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-vibe-border bg-vibe-canvas p-0.5">
              {toolbarButtons
                .filter((btn) => btn.show)
                .map((btn) => {
                  const Icon = btn.icon;
                  return (
                    <button
                      key={btn.action}
                      type="button"
                      aria-label={btn.label}
                      title={btn.label}
                      onClick={() => runAction(btn.action)}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
            </div>
          )}

          <div
            className="vibe-segmented shrink-0"
            role="group"
            aria-label={label}
          >
            <button
              type="button"
              aria-pressed={tab === "write"}
              onClick={() => setTab("write")}
              className={`vibe-segmented-btn ${
                tab === "write" ? "vibe-segmented-btn-active" : ""
              }`}
            >
              {t.common.mdWriteTab}
            </button>
            <button
              type="button"
              aria-pressed={tab === "preview"}
              onClick={() => setTab("preview")}
              className={`vibe-segmented-btn ${
                tab === "preview" ? "vibe-segmented-btn-active" : ""
              }`}
            >
              {t.common.mdPreviewTab}
            </button>
          </div>
        </div>
      </div>

      {tab === "write" ? (
        <textarea
          ref={textareaRef}
          id={id}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
            const k = e.key.toLowerCase();
            if (k === "b") {
              e.preventDefault();
              runAction("bold");
            } else if (k === "i") {
              e.preventDefault();
              runAction("italic");
            }
          }}
          className="vibe-textarea"
        />
      ) : (
        <div
          className="min-h-[84px] rounded-lg border border-vibe-border bg-vibe-canvas px-3.5 py-3 text-sm text-vibe-ink"
          style={{ minHeight: `${Math.max(3, rows) * 1.65}rem` }}
        >
          {value.trim() ? (
            <MarkdownContent content={value} />
          ) : (
            <p className="text-xs text-vibe-dim">{t.common.mdPreviewEmpty}</p>
          )}
        </div>
      )}
    </div>
  );
}

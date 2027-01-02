"use client";

import { useState } from "react";
import { SliderField, Text } from "@aws-amplify/ui-react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { RubricCriterionMeta } from "@/lib/ielts/rubrics";
import { useLocale } from "@/components/providers/LocaleProvider";

const BAND_PILLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export function RubricPanel({
  title,
  criteria,
  scores,
  computedBand,
  onChange,
  readOnly,
}: {
  title: string;
  criteria: readonly RubricCriterionMeta[];
  scores: Record<string, number>;
  computedBand: number | null;
  onChange?: (key: string, val: number) => void;
  readOnly?: boolean;
}) {
  const { t, locale } = useLocale();
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  return (
    <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-vibe-sub">{title}</span>
        <span className="vibe-brand-bg shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 font-tabular text-xs font-bold">
          {t.reports.bandPrefix}{" "}
          <span className="font-mono">{computedBand != null ? computedBand.toFixed(1) : "—"}</span>
        </span>
      </div>

      <div className="space-y-3.5">
        {criteria.map((c) => {
          const val = Math.min(9, Math.max(0, Math.round(scores[c.key] ?? 6)));
          const labelText = locale === "vi" && c.labelVi ? c.labelVi : c.label;
          const hint =
            (locale === "vi" ? c.bandHintsVi?.[val] : c.bandHints[val]) ??
            (locale === "vi" && c.descriptionVi ? c.descriptionVi : c.description);
          const isOpen = expandedKey === c.key;
          return (
            <div key={c.key} className="rounded-lg border border-vibe-border bg-vibe-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedKey(isOpen ? null : c.key)}
                  className="flex min-h-[40px] items-center gap-1.5 text-left text-xs font-bold text-vibe-ink sm:min-h-0"
                >
                  <span className="rounded bg-vibe-muted px-1.5 py-0.5 font-mono text-[10px]">
                    {c.shortLabel}
                  </span>
                  <span>{labelText}</span>
                  {isOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0 text-vibe-dim" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-vibe-dim" />
                  )}
                </button>
                <span className="shrink-0 font-mono font-tabular text-sm font-extrabold text-vibe-brand">
                  {val}.0
                </span>
              </div>

              {readOnly ? (
                <div
                  role="progressbar"
                  aria-valuenow={Math.round((val / 9) * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuetext={`${val}.0 / 9.0`}
                  aria-label={`${labelText}: ${val}.0 / 9.0`}
                  className="mt-2 h-2 overflow-hidden rounded-full bg-vibe-muted"
                >
                  <div
                    className="h-full rounded-full bg-vibe-primary transition-all"
                    style={{ width: `${(val / 9) * 100}%` }}
                  />
                </div>
              ) : (
                <div className="mt-2 space-y-2">
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10 sm:gap-1">
                    {BAND_PILLS.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => onChange?.(c.key, b)}
                        className={`min-h-[40px] rounded py-1 font-mono font-tabular text-xs font-bold transition sm:min-h-[30px] sm:text-[11px] ${
                          val === b
                            ? "vibe-brand-bg shadow-xs"
                            : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:border-vibe-primary hover:text-vibe-ink"
                        }`}
                        aria-label={`${labelText} ${t.reports.bandPrefix} ${b}`}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                  <SliderField
                    label={labelText}
                    labelHidden
                    min={0}
                    max={9}
                    step={1}
                    value={val}
                    onChange={(v) => onChange?.(c.key, v)}
                    isValueHidden
                  />
                </div>
              )}

              <Text fontSize="0.72rem" variation="tertiary" className="mt-1.5 block leading-snug">
                {hint}
              </Text>

              {isOpen && (
                <div className="mt-2.5 max-h-48 space-y-1 overflow-y-auto border-t border-vibe-border pt-2 text-[11px] text-vibe-sub">
                  {[9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((b) => (
                    <div
                      key={b}
                      className={`rounded px-1.5 py-0.5 ${
                        val === b
                          ? "vibe-nav-active font-bold"
                          : ""
                      }`}
                    >
                      <strong>{t.reports.bandPrefix} {b}:</strong>{" "}
                      {(locale === "vi" ? c.bandHintsVi?.[b] : c.bandHints[b]) ?? c.bandHints[b]}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

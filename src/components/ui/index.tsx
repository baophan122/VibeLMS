"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Badge, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { Check, Copy, Trash2, X } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--vibe-secondary,#0E7490)] sm:text-xs">
            {eyebrow}
          </div>
        )}
        <Heading level={1} className="break-words text-xl font-extrabold tracking-tight text-vibe-ink sm:text-2xl">
          {title}
        </Heading>
        {subtitle && (
          <Text variation="secondary" fontSize="0.875rem" marginTop="0.2rem" className="block break-words">
            {subtitle}
          </Text>
        )}
      </div>
      {actions && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end sm:gap-2.5">
          {actions}
        </div>
      )}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  accentColor = "#1D4E89",
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  accentColor?: string;
}) {
  return (
    <Card variation="outlined" padding="0" className="transition hover:shadow-sm">
      <div className="flex items-start justify-between gap-2.5 p-3.5 sm:gap-3 sm:p-5">
        <div className="min-w-0 flex-1">
          <div className="break-words text-[10px] font-bold uppercase leading-snug tracking-wider text-vibe-dim sm:text-xs">
            {label}
          </div>
          <div className="font-tabular mt-1.5 break-words font-mono text-xl font-extrabold leading-tight text-vibe-ink sm:text-2xl">
            {value}
          </div>
          {hint && (
            <div className="mt-1 break-words text-[11px] leading-snug text-vibe-sub sm:text-xs">
              {hint}
            </div>
          )}
        </div>
        {icon && (
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white sm:h-10 sm:w-10 sm:rounded-xl [&_svg]:h-4 [&_svg]:w-4 sm:[&_svg]:h-5 sm:[&_svg]:w-5"
            style={{ backgroundColor: accentColor }}
          >
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}

export function BandBadge({ band, label }: { band: number | null | undefined; label?: string }) {
  const display = band == null ? "—" : band.toFixed(1);
  const variation =
    band == null
      ? undefined
      : band >= 7.5
        ? "success"
        : band >= 6.0
          ? "info"
          : "warning";

  return (
    <Badge variation={variation} size="small" className="shrink-0 whitespace-nowrap font-mono font-tabular">
      {label ? `${label} ` : ""}
      {display}
    </Badge>
  );
}

const STATUS_VARIATION: Record<string, "info" | "warning" | "success" | "error" | undefined> = {
  IN_PROGRESS: "info",
  SUBMITTED: "warning",
  IN_REVIEW: "warning",
  GRADED: "success",
  REVISION_REQUESTED: "error",
  PUBLISHED: "success",
  DRAFT: undefined,
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = useLocale();
  const label = (t.status as Record<string, string>)[status] ?? status;
  return (
    <Badge variation={STATUS_VARIATION[status]} size="small" className="shrink-0 whitespace-nowrap">
      {label}
    </Badge>
  );
}

export function SkillBadge({ skill }: { skill: string }) {
  const { t } = useLocale();
  const localized =
    skill === "LISTENING"
      ? t.ielts.skillListening
      : skill === "READING"
        ? t.ielts.skillReading
        : skill === "WRITING"
          ? t.ielts.skillWriting
          : skill === "SPEAKING"
            ? t.ielts.skillSpeaking
            : skill === "GRAMMAR"
              ? t.exercises.skillGrammar
              : skill === "VOCABULARY"
                ? t.exercises.skillVocabulary
                : skill === "MIXED"
                  ? t.exercises.skillMixed
                  : skill.replace(/_/g, " ");
  return (
    <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
      {localized}
    </Badge>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <Card variation="outlined" padding="3rem 1.5rem">
      <div className="mx-auto flex max-w-md flex-col items-center text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-vibe-muted text-vibe-sub">
          {icon}
        </div>
        <Heading level={5} className="font-bold">
          {title}
        </Heading>
        <Text variation="secondary" fontSize="0.875rem" marginTop="0.5rem">
          {description}
        </Text>
        {action && <div className="mt-5">{action}</div>}
      </div>
    </Card>
  );
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide,
  size,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  wide?: boolean;
  size?: "md" | "lg" | "xl";
}) {
  const titleId = useId();
  const { t } = useLocale();
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  const maxW =
    size === "xl" ? "max-w-5xl" : size === "lg" || wide ? "max-w-3xl" : "max-w-xl";
  return (
    <div
      className="vibe-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          "vibe-card max-h-[92dvh] w-full overflow-x-hidden overflow-y-auto p-4 shadow-xl sm:p-6",
          maxW,
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-vibe-border pb-3">
          <div className="min-w-0">
            <Heading id={titleId} level={4} className="break-words font-bold">
              {title}
            </Heading>
            {subtitle && (
              <Text variation="secondary" fontSize="0.82rem" marginTop="0.15rem" className="block break-words">
                {subtitle}
              </Text>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.nav.closeModalLabel}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-vibe-border bg-vibe-canvas text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink sm:h-8 sm:w-8"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  subtitle,
  body,
  confirmLabel,
  busy = false,
  destructive = true,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  subtitle?: string;
  body: string;
  confirmLabel?: string;
  busy?: boolean;
  destructive?: boolean;
}) {
  const { t } = useLocale();
  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      subtitle={subtitle}
    >
      <p className="text-sm text-vibe-sub">{body}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button isDisabled={busy} onClick={onClose}>
          {t.common.cancel}
        </Button>
        <Button
          variation={destructive ? "destructive" : "primary"}
          isLoading={busy}
          onClick={onConfirm}
        >
          {destructive && <Trash2 className="mr-1.5 h-4 w-4" />}
          {confirmLabel ?? t.common.delete}
        </Button>
      </div>
    </ModalDialog>
  );
}

export function CopyCodePill({
  code,
  prefix,
  title,
  className,
}: {
  code: string;
  prefix?: string;
  title?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in insecure context
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={title}
      className={cn(
        "inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs font-bold text-vibe-ink transition hover:border-[var(--vibe-primary,#1D4E89)] sm:min-h-[34px]",
        className,
      )}
    >
      {prefix && <span className="text-vibe-sub">{prefix}:</span>}
      <span className="font-mono text-sm tracking-wider text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]">
        {code}
      </span>
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-600" />
      ) : (
        <Copy className="h-3.5 w-3.5 text-vibe-dim" />
      )}
    </button>
  );
}

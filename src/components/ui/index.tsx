"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Badge, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { Check, Copy, Trash2, X } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { cn } from "@/lib/utils";
export {
  BrandLockup,
  BrandMark,
  WORDMARK_ASPECT_THRESHOLD,
  type BrandLockupProps,
  type BrandMarkProps,
  type BrandMarkSize,
} from "./BrandMark";
export { UserAvatar, type UserAvatarSize } from "./UserAvatar";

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
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-vibe-secondary sm:text-xs">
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

const STAT_NUMERIC_VALUE_RE = /^[~+\-<>≤≥]?\s*\d[\d.,:/%×x\s-]*$/;

export function StatCard({
  label,
  value,
  hint,
  icon,
  accentColor = "var(--vibe-primary, #1D4E89)",
  monoValue,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  accentColor?: string;
  monoValue?: boolean;
}) {
  const useMono =
    monoValue ??
    (typeof value === "number" ||
      (typeof value === "string" && STAT_NUMERIC_VALUE_RE.test(value.trim())));

  return (
    <Card variation="outlined" padding="0" className="transition hover:shadow-sm">
      <div className="flex items-start justify-between gap-2.5 p-3.5 sm:gap-3 sm:p-5">
        <div className="min-w-0 flex-1">
          <div className="break-words text-[10px] font-bold uppercase leading-snug tracking-wider text-vibe-dim sm:text-xs">
            {label}
          </div>
          <div
            className={cn(
              "font-tabular mt-1.5 break-words text-xl font-extrabold leading-tight text-vibe-ink sm:text-2xl",
              useMono && "font-mono",
            )}
          >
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
    <Badge variation={variation} size="small" className="shrink-0 whitespace-nowrap font-tabular">
      {label ? `${label} ` : ""}
      <span className="font-mono">{display}</span>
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
  description?: string;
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
        {description && description.trim().length > 0 && (
          <Text variation="secondary" fontSize="0.875rem" marginTop="0.5rem">
            {description}
          </Text>
        )}
        {action && <div className="mt-5">{action}</div>}
      </div>
    </Card>
  );
}

const MODAL_FOCUSABLE_SELECTOR =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface OverlayLayerEntry {
  id: string;
  lockScroll: boolean;
}

const overlayLayerStack: OverlayLayerEntry[] = [];
let savedOverlayBodyOverflow: string | null = null;
let activeOverlayScrollLocks = 0;

function acquireOverlayScrollLock(): void {
  if (activeOverlayScrollLocks === 0 && typeof document !== "undefined") {
    savedOverlayBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  activeOverlayScrollLocks += 1;
}

function releaseOverlayScrollLock(): void {
  activeOverlayScrollLocks = Math.max(0, activeOverlayScrollLocks - 1);
  if (activeOverlayScrollLocks === 0 && typeof document !== "undefined") {
    document.body.style.overflow = savedOverlayBodyOverflow ?? "";
    savedOverlayBodyOverflow = null;
  }
}

export function pushOverlayLayer(
  id: string,
  options?: { lockScroll?: boolean },
): void {
  const lockScroll = options?.lockScroll ?? true;
  const existingIdx = overlayLayerStack.findIndex((entry) => entry.id === id);
  if (existingIdx !== -1) {
    const [existing] = overlayLayerStack.splice(existingIdx, 1);
    if (existing.lockScroll !== lockScroll) {
      if (lockScroll) {
        acquireOverlayScrollLock();
      } else {
        releaseOverlayScrollLock();
      }
      existing.lockScroll = lockScroll;
    }
    overlayLayerStack.push(existing);
    return;
  }
  if (lockScroll) {
    acquireOverlayScrollLock();
  }
  overlayLayerStack.push({ id, lockScroll });
}

export function popOverlayLayer(id: string): void {
  let existingIdx = -1;
  for (let i = overlayLayerStack.length - 1; i >= 0; i--) {
    if (overlayLayerStack[i].id === id) {
      existingIdx = i;
      break;
    }
  }
  if (existingIdx === -1) return;
  const [removed] = overlayLayerStack.splice(existingIdx, 1);
  if (removed.lockScroll) {
    releaseOverlayScrollLock();
  }
}

export function isTopOverlayLayer(id: string): boolean {
  return (
    overlayLayerStack.length > 0 &&
    overlayLayerStack[overlayLayerStack.length - 1].id === id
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
  const modalId = useId();
  const titleId = useId();
  const subtitleId = useId();
  const { t } = useLocale();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropPointerDownRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    backdropPointerDownRef.current = false;
    if (!open) return;
    pushOverlayLayer(modalId);
    const previousActive = document.activeElement as HTMLElement | null;

    const focusTimer = window.requestAnimationFrame(() => {
      if (!isTopOverlayLayer(modalId)) return;
      const container = dialogRef.current;
      if (!container) return;
      if (container.contains(document.activeElement)) return;
      const autoFocusEl = container.querySelector<HTMLElement>("[autofocus]");
      if (autoFocusEl && !autoFocusEl.hasAttribute("disabled")) {
        autoFocusEl.focus();
        return;
      }
      const firstInput = container.querySelector<HTMLElement>(
        'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])',
      );
      if (firstInput && firstInput.offsetParent !== null) {
        firstInput.focus();
        return;
      }
      const firstFocusable = Array.from(
        container.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE_SELECTOR),
      ).find((el) => el.offsetParent !== null);
      if (firstFocusable) {
        firstFocusable.focus();
        return;
      }
      container.focus();
    });

    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(modalId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab") {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (active === first || !active || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !active || !container.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      window.removeEventListener("keydown", onKey);
      popOverlayLayer(modalId);
      if (
        previousActive &&
        previousActive.isConnected &&
        typeof previousActive.focus === "function"
      ) {
        previousActive.focus();
      }
    };
  }, [open, modalId]);

  if (!open) return null;
  const maxW =
    size === "xl" ? "max-w-5xl" : size === "lg" || wide ? "max-w-3xl" : "max-w-xl";
  return (
    <div
      className="vibe-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const startedOnBackdrop = backdropPointerDownRef.current;
        backdropPointerDownRef.current = false;
        if (startedOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={cn(
          "vibe-card max-h-[92dvh] w-full overflow-x-hidden overflow-y-auto p-4 shadow-xl focus:outline-none sm:p-6",
          maxW,
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-vibe-border pb-3">
          <div className="min-w-0">
            <Heading id={titleId} level={4} className="break-words font-bold">
              {title}
            </Heading>
            {subtitle && (
              <Text
                id={subtitleId}
                variation="secondary"
                fontSize="0.82rem"
                marginTop="0.15rem"
                className="block break-words"
              >
                {subtitle}
              </Text>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.nav.closeModalLabel}
            title={t.nav.closeModalLabel}
            className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
          >
            <X className="h-3.5 w-3.5" />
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
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
        <Button type="button" isDisabled={busy} onClick={onClose}>
          {t.common.cancel}
        </Button>
        <Button
          type="button"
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
  ariaLabel,
  className,
}: {
  code: string;
  prefix?: string;
  title?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        setCopied(false);
      }, 1800);
    } catch {
      // Clipboard unavailable in insecure context
    }
  }

  const label = ariaLabel ?? title ?? (prefix ? `${prefix}: ${code}` : code);

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={title}
      aria-label={label}
      className={cn(
        "inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs font-bold text-vibe-ink transition hover:border-vibe-primary sm:min-h-[34px]",
        className,
      )}
    >
      {prefix && <span className="text-vibe-sub">{prefix}:</span>}
      <span className="font-mono font-tabular text-sm tracking-wider text-vibe-brand">
        {code}
      </span>
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5 text-vibe-dim" aria-hidden="true" />
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? t.common.copied : ""}
      </span>
    </button>
  );
}

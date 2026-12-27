"use client";

import { useEffect, type ReactNode } from "react";
import { Badge, Card, Flex, Heading, Text, Button } from "@aws-amplify/ui-react";
import { X } from "lucide-react";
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
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <div className="mb-1 text-xs font-bold uppercase tracking-wider text-[var(--vibe-secondary,#0E7490)]">
            {eyebrow}
          </div>
        )}
        <Heading level={2} className="text-2xl font-extrabold tracking-tight text-vibe-ink">
          {title}
        </Heading>
        {subtitle && (
          <Text variation="secondary" fontSize="0.9rem" marginTop="0.25rem" className="block">
            {subtitle}
          </Text>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:justify-end">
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
    <Card variation="outlined" padding="1.25rem" className="transition hover:shadow-sm">
      <Flex justifyContent="space-between" alignItems="flex-start" gap="0.75rem">
        <div>
          <Text fontSize="0.75rem" fontWeight="700" variation="tertiary" className="uppercase tracking-wider">
            {label}
          </Text>
          <div className="font-tabular mt-1.5 font-mono text-2xl font-extrabold text-vibe-ink">
            {value}
          </div>
          {hint && (
            <Text fontSize="0.78rem" variation="secondary" marginTop="0.2rem" className="block">
              {hint}
            </Text>
          )}
        </div>
        {icon && (
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: accentColor }}
          >
            {icon}
          </div>
        )}
      </Flex>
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

const STATUS_MAP: Record<string, { label: string; variation?: "info" | "warning" | "success" | "error" }> = {
  IN_PROGRESS: { label: "In Progress", variation: "info" },
  SUBMITTED: { label: "Pending Grading", variation: "warning" },
  IN_REVIEW: { label: "In Review", variation: "warning" },
  GRADED: { label: "Graded", variation: "success" },
  REVISION_REQUESTED: { label: "Revision Requested", variation: "error" },
  PUBLISHED: { label: "Published", variation: "success" },
  DRAFT: { label: "Draft" },
};

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_MAP[status] ?? { label: status };
  return (
    <Badge variation={meta.variation} size="small" className="shrink-0 whitespace-nowrap">
      {meta.label}
    </Badge>
  );
}

export function SkillBadge({ skill }: { skill: string }) {
  return (
    <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
      {skill.replace(/_/g, " ")}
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
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const maxW =
    size === "xl" ? "max-w-5xl" : size === "lg" || wide ? "max-w-3xl" : "max-w-xl";
  return (
    <div
      className="vibe-modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          "vibe-card max-h-[90vh] w-full overflow-x-hidden overflow-y-auto p-6 shadow-xl",
          maxW,
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-vibe-border pb-3">
          <div className="min-w-0">
            <Heading level={4} className="font-bold">
              {title}
            </Heading>
            {subtitle && (
              <Text variation="secondary" fontSize="0.82rem" marginTop="0.15rem" className="block">
                {subtitle}
              </Text>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-vibe-border bg-vibe-canvas text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { Badge, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { CheckCircle2, Clock, Inbox, XCircle } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateShort } from "@/lib/utils";

export interface SharedClassRequestRow {
  id: string;
  kind: "IELTS_JOIN" | "CLASS_SWITCH";
  createdAt: string;
  student: { id: string; name: string; email: string };
  fromClassroom: { id: string; title: string } | null;
  targetClassroom: { id: string; title: string; isIeltsClass: boolean };
}

export function ClassRequestsCard({
  title,
  subtitle,
  emptyText,
  requests,
  busyId,
  onDecide,
  showDate = false,
  className,
}: {
  title: string;
  subtitle: string;
  emptyText?: string;
  requests: SharedClassRequestRow[];
  busyId: string | null;
  onDecide: (requestId: string, decision: "APPROVE" | "REJECT") => void;
  showDate?: boolean;
  className?: string;
}) {
  const { t, locale } = useLocale();

  if (requests.length === 0 && !emptyText) return null;

  return (
    <Card variation="outlined" padding="1.25rem" className={className}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
            <Clock className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Heading level={5} className="font-bold">
                {title}
              </Heading>
              {requests.length > 0 && (
                <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
                  {requests.length}
                </Badge>
              )}
            </div>
            <Text fontSize="0.8rem" variation="secondary" className="mt-0.5 block">
              {subtitle}
            </Text>
          </div>
        </div>
      </div>

      {requests.length === 0 ? (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-dashed border-vibe-border bg-vibe-canvas/60 px-4 py-3 text-xs text-vibe-sub">
          <Inbox className="h-4 w-4 shrink-0 text-vibe-dim" />
          <span>{emptyText}</span>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-vibe-border border-t border-vibe-border">
          {requests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-3 last:pb-0"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/profile/${req.student.id}`}
                    className="text-sm font-bold text-vibe-ink hover:underline"
                  >
                    {req.student.name}
                  </Link>
                  <Badge
                    size="small"
                    variation={req.kind === "CLASS_SWITCH" ? "warning" : "info"}
                  >
                    {req.kind === "CLASS_SWITCH"
                      ? t.classrooms.classSwitchRequestLabel
                      : t.classrooms.ieltsJoinRequestLabel}
                  </Badge>
                </div>
                <div className="mt-0.5 text-xs text-vibe-sub">
                  {req.student.email} ·{" "}
                  {req.fromClassroom
                    ? `${t.classrooms.fromClassLabel} ${req.fromClassroom.title} → ${req.targetClassroom.title}`
                    : `${t.classrooms.toClassLabel} ${req.targetClassroom.title}`}
                  {showDate ? ` · ${formatDateShort(req.createdAt, locale)}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="small"
                  variation="primary"
                  isLoading={busyId === req.id}
                  onClick={() => onDecide(req.id, "APPROVE")}
                >
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                  {t.classrooms.approveBtn}
                </Button>
                <Button
                  size="small"
                  isDisabled={busyId === req.id}
                  onClick={() => onDecide(req.id, "REJECT")}
                >
                  <XCircle className="mr-1 h-3.5 w-3.5" />
                  {t.classrooms.rejectBtn}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

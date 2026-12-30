"use client";

import Link from "next/link";
import { Badge, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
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
      <div className="mb-3">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-600" />
          <Heading level={5} className="text-sm font-extrabold text-vibe-ink">
            {title}
          </Heading>
          {requests.length > 0 && (
            <Badge size="small" variation="warning">
              {requests.length}
            </Badge>
          )}
        </div>
        <Text fontSize="0.78rem" variation="tertiary" className="mt-0.5 block">
          {subtitle}
        </Text>
      </div>

      {requests.length === 0 ? (
        <Text fontSize="0.85rem" variation="tertiary">
          {emptyText}
        </Text>
      ) : (
        <div className="divide-y divide-vibe-border">
          {requests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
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

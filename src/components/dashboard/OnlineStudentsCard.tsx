"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Badge, Card, Heading, Text } from "@aws-amplify/ui-react";
import { PRESENCE_POLL_INTERVAL_MS } from "@/lib/auth/presence";
import { useLocale } from "@/components/providers/LocaleProvider";
import { UserAvatar } from "@/components/ui";

export interface OnlineStudentChip {
  id: string;
  name: string;
  avatarColor: string;
  avatarFileId: string | null;
}

const VISIBILITY_COOLDOWN_MS = 15_000;

export function OnlineStudentsCard({
  initialOnline,
}: {
  initialOnline: OnlineStudentChip[];
}) {
  const { t } = useLocale();
  const [onlineStudents, setOnlineStudents] = useState<OnlineStudentChip[]>(initialOnline);
  const lastPollAtRef = useRef(0);

  useEffect(() => {
    setOnlineStudents(initialOnline);
  }, [initialOnline]);

  useEffect(() => {
    let active = true;
    lastPollAtRef.current = Date.now();
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      lastPollAtRef.current = Date.now();
      try {
        const res = await fetch("/api/presence/students?onlineOnly=1", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!active || !Array.isArray(data.students)) return;
        setOnlineStudents(
          data.students
            .filter((s: { isOnline: boolean }) => s.isOnline)
            .map((s: OnlineStudentChip) => ({
              id: s.id,
              name: s.name,
              avatarColor: s.avatarColor,
              avatarFileId: s.avatarFileId,
            })),
        );
      } catch {
        // ignore transient poll errors
      }
    };
    const timer = window.setInterval(poll, PRESENCE_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastPollAtRef.current < VISIBILITY_COOLDOWN_MS) return;
      void poll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <Card variation="outlined" padding="1.25rem">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              onlineStudents.length > 0 ? "bg-emerald-500" : "bg-slate-400"
            }`}
            aria-hidden="true"
          />
          <Heading level={5} className="font-bold">
            {t.common.onlineStudentsTitle}
          </Heading>
        </div>
        <Badge
          size="small"
          variation={onlineStudents.length > 0 ? "success" : undefined}
          className="shrink-0 whitespace-nowrap"
        >
          {onlineStudents.length} {t.common.onlineNow}
        </Badge>
      </div>
      {onlineStudents.length === 0 ? (
        <Text variation="tertiary" fontSize="0.85rem">
          {t.common.noStudentsOnline}
        </Text>
      ) : (
        <div className="flex flex-wrap gap-2">
          {onlineStudents.map((s) => (
            <Link
              key={s.id}
              href={`/profile/${s.id}`}
              className="inline-flex items-center gap-2 rounded-full border border-vibe-border bg-vibe-canvas py-1 pl-1.5 pr-3 text-xs font-semibold text-vibe-ink transition hover:border-emerald-500"
            >
              <span className="relative">
                <UserAvatar
                  name={s.name}
                  avatarFileId={s.avatarFileId}
                  avatarColor={s.avatarColor}
                  size="xs"
                />
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-vibe-canvas bg-emerald-500" />
              </span>
              <span className="max-w-[140px] truncate">{s.name}</span>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

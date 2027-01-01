"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatSessionTimeRange } from "@/lib/classrooms/session-format";
import { formatDateShort } from "@/lib/utils";

export function LocalSessionDateTime({
  startsAt,
  endsAt,
}: {
  startsAt: string;
  endsAt: string;
}) {
  const { locale } = useLocale();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <>
      {formatDateShort(startsAt, locale, mounted ? null : "UTC")} ·{" "}
      {formatSessionTimeRange(startsAt, endsAt, locale, !mounted)}
    </>
  );
}

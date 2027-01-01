"use client";

import { useEffect, useState } from "react";
import { Alert, Button } from "@aws-amplify/ui-react";
import { CheckCircle2, Clock, Loader2 } from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { ATTENDANCE_STATUSES, type AttendanceStatus } from "@/lib/classrooms/attendance";
import { getInitials } from "@/lib/utils";

interface RosterAttendanceRow {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  avatarFileId: string | null;
  status: AttendanceStatus | null;
  durationMinutes: number | null;
  note: string;
}

const STATUS_STYLE: Record<AttendanceStatus, string> = {
  PRESENT: "border-emerald-600 bg-emerald-600 text-white",
  LATE: "border-amber-700 bg-amber-700 text-white",
  ABSENT: "border-rose-600 bg-rose-600 text-white",
  EXCUSED: "border-slate-600 bg-slate-600 text-white",
  MAKEUP: "border-teal-700 bg-teal-700 text-white",
};

export function SessionAttendanceModal({
  open,
  sessionId,
  sessionTitle,
  onClose,
  onSaved,
}: {
  open: boolean;
  sessionId: string | null;
  sessionTitle: string;
  onClose: () => void;
  onSaved?: (
    sessionId: string,
    attendances: Array<{ studentId: string; status: string; durationMinutes: number | null; note: string }>,
  ) => void;
}) {
  const { t } = useLocale();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [defaultMinutes, setDefaultMinutes] = useState(90);
  const [rows, setRows] = useState<RosterAttendanceRow[]>([]);

  useEffect(() => {
    if (!open || !sessionId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/sessions/${sessionId}/attendance`)
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok) {
          setError(data.error ?? t.attendance.loadError);
          setRows([]);
          return;
        }
        setDefaultMinutes(data.defaultMinutes ?? 90);
        setRows(
          (data.roster ?? []).map((r: RosterAttendanceRow) => ({
            ...r,
            status: r.status ?? "PRESENT",
          })),
        );
      })
      .catch(() => {
        if (!cancelled) setError(t.attendance.loadError);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, sessionId, t.attendance.loadError]);

  function statusLabel(s: AttendanceStatus): string {
    if (s === "PRESENT") return t.attendance.statusPresent;
    if (s === "LATE") return t.attendance.statusLate;
    if (s === "ABSENT") return t.attendance.statusAbsent;
    if (s === "EXCUSED") return t.attendance.statusExcused;
    return t.attendance.statusMakeup;
  }

  function setRowStatus(studentId: string, status: AttendanceStatus) {
    setRows((prev) => prev.map((r) => (r.id === studentId ? { ...r, status } : r)));
  }

  function setRowMinutes(studentId: string, val: string) {
    const parsed = val.trim() ? Number(val) : null;
    setRows((prev) =>
      prev.map((r) =>
        r.id === studentId
          ? { ...r, durationMinutes: parsed != null && Number.isFinite(parsed) ? Math.round(parsed) : null }
          : r,
      ),
    );
  }

  function setRowNote(studentId: string, note: string) {
    setRows((prev) => prev.map((r) => (r.id === studentId ? { ...r, note } : r)));
  }

  function markAllPresent() {
    setRows((prev) => prev.map((r) => ({ ...r, status: "PRESENT" })));
  }

  async function handleSave() {
    if (!sessionId || rows.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/attendance`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries: rows.map((r) => ({
            studentId: r.id,
            status: r.status ?? "PRESENT",
            durationMinutes: r.durationMinutes,
            note: r.note,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.attendance.saveError);
        return;
      }
      onSaved?.(sessionId, data.attendances ?? []);
      onClose();
    } catch {
      setError(t.attendance.saveError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t.attendance.modalTitle}
      subtitle={sessionTitle}
      size="lg"
    >
      <div className="space-y-4">
        {error && <Alert variation="error">{error}</Alert>}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-vibe-sub">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{t.common.loading}</span>
          </div>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-vibe-sub">{t.attendance.noStudents}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-vibe-sub">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                {t.attendance.defaultDurationLabel}:{" "}
                <strong className="font-mono text-vibe-ink">
                  {defaultMinutes} {t.common.mins}
                </strong>
              </span>
              {rows.length > 1 && (
                <button
                  type="button"
                  onClick={markAllPresent}
                  className="inline-flex items-center gap-1 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-semibold text-vibe-ink hover:bg-vibe-muted"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  {t.attendance.markAllPresent}
                </button>
              )}
            </div>

            <div className="divide-y divide-vibe-border rounded-xl border border-vibe-border bg-vibe-canvas">
              {rows.map((r) => (
                <div key={r.id} className="space-y-2.5 p-3.5">
                  <div className="flex items-center gap-2.5">
                    {r.avatarFileId ? (
                      <img
                        src={`/api/files/${r.avatarFileId}`}
                        alt={r.name}
                        className="h-8 w-8 shrink-0 rounded-full border border-vibe-border object-cover"
                      />
                    ) : (
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: r.avatarColor }}
                      >
                        {getInitials(r.name)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-vibe-ink">{r.name}</div>
                      <div className="truncate text-[11px] text-vibe-dim">{r.email}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {ATTENDANCE_STATUSES.map((st) => {
                      const active = r.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setRowStatus(r.id, st)}
                          className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-bold transition sm:min-h-0 ${
                            active
                              ? STATUS_STYLE[st]
                              : "border-vibe-border bg-vibe-surface text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
                          }`}
                        >
                          {statusLabel(st)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={15}
                        max={720}
                        step={15}
                        placeholder={String(defaultMinutes)}
                        value={r.durationMinutes ?? ""}
                        onChange={(e) => setRowMinutes(r.id, e.target.value)}
                        aria-label={t.attendance.durationOverride}
                        className="min-h-[36px] w-full rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-1 font-mono text-xs text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0"
                      />
                      <span className="shrink-0 text-[11px] text-vibe-dim">{t.common.mins}</span>
                    </div>
                    <input
                      type="text"
                      maxLength={300}
                      placeholder={t.attendance.notePlaceholder}
                      value={r.note}
                      onChange={(e) => setRowNote(r.id, e.target.value)}
                      className="min-h-[36px] w-full rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-1 text-xs text-vibe-ink placeholder:text-vibe-dim focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button size="small" onClick={onClose}>
                {t.common.cancel}
              </Button>
              <Button size="small" variation="primary" isLoading={saving} onClick={handleSave}>
                {t.attendance.saveBtn}
              </Button>
            </div>
          </>
        )}
      </div>
    </ModalDialog>
  );
}

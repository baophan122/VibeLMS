"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Flex, Heading, Text } from "@aws-amplify/ui-react";
import {
  Check,
  CheckCircle2,
  Clock,
  Headphones,
  Lock,
  Mic,
  Play,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { computeScopedSectionDurationSec } from "@/lib/ielts/attempt-scope";
import { formatDateTime } from "@/lib/utils";

export interface LobbySectionGroup {
  id: string;
  title: string;
  questionCount: number;
  promptMeta?: { recommendedMinutes?: number } | null;
}

export interface LobbySection {
  skill: string;
  durationSec: number;
  audioMode?: string;
  questionCount: number;
  groups: LobbySectionGroup[];
}

export function TestLobbyClient({
  testId,
  assignmentId,
  assignedGroupIds = null,
  title,
  description,
  module,
  allowExam,
  allowPractice,
  lockSections = false,
  openAt = null,
  dueAt = null,
  attemptsUsed,
  maxAttempts,
  isStaff = false,
  resumableModes = [],
  resumableSelectedGroupsByMode = {},
  dictationHref = null,
  sections,
}: {
  testId: string;
  assignmentId: string | null;
  assignedGroupIds?: string[] | null;
  title: string;
  description: string;
  module: string;
  allowExam: boolean;
  allowPractice: boolean;
  lockSections?: boolean;
  openAt?: string | null;
  dueAt?: string | null;
  attemptsUsed?: number;
  maxAttempts?: number;
  isStaff?: boolean;
  resumableModes?: Array<"EXAM" | "PRACTICE">;
  resumableSelectedGroupsByMode?: Partial<Record<"EXAM" | "PRACTICE", string[] | null>>;
  dictationHref?: string | null;
  sections: LobbySection[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [mode, setMode] = useState<"EXAM" | "PRACTICE">(() => {
    if (resumableModes.includes("EXAM") && allowExam) return "EXAM";
    if (resumableModes.includes("PRACTICE") && allowPractice) return "PRACTICE";
    return allowExam ? "EXAM" : "PRACTICE";
  });
  const allGroupIds = useMemo(
    () => sections.flatMap((s) => s.groups.map((g) => g.id)),
    [sections],
  );
  const hasAssignment = Boolean(assignmentId);
  const assignedGroupIdSet = useMemo(
    () => (assignedGroupIds && assignedGroupIds.length > 0 ? new Set(assignedGroupIds) : null),
    [assignedGroupIds],
  );
  const allowedGroupIds = useMemo(
    () =>
      assignedGroupIdSet
        ? allGroupIds.filter((id) => assignedGroupIdSet.has(id))
        : allGroupIds,
    [allGroupIds, assignedGroupIdSet],
  );
  const allowedGroupIdSet = useMemo(() => new Set(allowedGroupIds), [allowedGroupIds]);
  const isAssignedPartial =
    hasAssignment &&
    assignedGroupIdSet !== null &&
    allowedGroupIds.length > 0 &&
    allowedGroupIds.length < allGroupIds.length;
  const canCustomizeSections = allGroupIds.length > 1;
  const [scopeMode, setScopeMode] = useState<"FULL" | "CUSTOM">(() =>
    isAssignedPartial ? "CUSTOM" : "FULL",
  );
  const [customGroupIds, setCustomGroupIds] = useState<string[]>(() => allowedGroupIds);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [soundStatus, setSoundStatus] = useState<"idle" | "played" | "confirmed" | "error">("idle");
  const [micStatus, setMicStatus] = useState<"idle" | "ok" | "denied">("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mountedRef = useRef(true);
  const micReqGenRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      micReqGenRef.current += 1;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
    };
  }, []);

  async function playTestChime() {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 700);
      setSoundStatus((prev) => (prev === "confirmed" ? "confirmed" : "played"));
    } catch {
      setSoundStatus("error");
    }
  }

  async function checkMicrophone() {
    const reqGen = ++micReqGenRef.current;
    try {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current || micReqGenRef.current !== reqGen) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      streamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      setMicStatus("ok");
      let ticks = 0;
      intervalRef.current = setInterval(() => {
        if (!mountedRef.current || micReqGenRef.current !== reqGen) {
          if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          return;
        }
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setMicLevel(Math.min(100, Math.round(avg * 1.8)));
        ticks++;
        if (ticks > 30) {
          if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          stream.getTracks().forEach((tr) => tr.stop());
          if (streamRef.current === stream) streamRef.current = null;
          ctx.close().catch(() => {});
          if (audioCtxRef.current === ctx) audioCtxRef.current = null;
          setMicLevel(0);
        }
      }, 100);
    } catch {
      if (mountedRef.current && micReqGenRef.current === reqGen) {
        setMicStatus("denied");
      }
    }
  }

  useEffect(() => {
    if (!openAt && !dueAt) return;
    const id = setInterval(() => setNowMs(Date.now()), 10_000);
    return () => clearInterval(id);
  }, [openAt, dueAt]);

  const canResumeSelected = resumableModes.includes(mode);
  const isExamScopeLocked = hasAssignment && mode === "EXAM";
  const isScopeReadOnly = canResumeSelected || isExamScopeLocked;
  const resumedGroupIds = canResumeSelected
    ? (resumableSelectedGroupsByMode[mode] ?? null)
    : null;
  const effectiveSelectedSet = useMemo(() => {
    if (!canCustomizeSections) return new Set(allGroupIds);
    if (canResumeSelected) {
      return new Set(resumedGroupIds && resumedGroupIds.length > 0 ? resumedGroupIds : allGroupIds);
    }
    if (isExamScopeLocked) {
      return new Set(allowedGroupIds);
    }
    if (isAssignedPartial) {
      return new Set(customGroupIds.filter((id) => allowedGroupIdSet.has(id)));
    }
    if (scopeMode === "FULL") return new Set(allGroupIds);
    return new Set(customGroupIds);
  }, [
    canCustomizeSections,
    allGroupIds,
    canResumeSelected,
    resumedGroupIds,
    isExamScopeLocked,
    allowedGroupIds,
    isAssignedPartial,
    allowedGroupIdSet,
    scopeMode,
    customGroupIds,
  ]);

  const effectiveSelectedGroupIds = useMemo(
    () => allGroupIds.filter((id) => effectiveSelectedSet.has(id)),
    [allGroupIds, effectiveSelectedSet],
  );
  const isPartialSelection =
    canCustomizeSections &&
    effectiveSelectedGroupIds.length > 0 &&
    effectiveSelectedGroupIds.length < allGroupIds.length;
  const showInteractivePicker =
    canCustomizeSections &&
    (canResumeSelected
      ? Boolean(resumedGroupIds && resumedGroupIds.length > 0)
      : isExamScopeLocked
        ? isAssignedPartial
        : isAssignedPartial
          ? true
          : scopeMode === "CUSTOM");
  const noSectionSelected =
    canCustomizeSections && !isScopeReadOnly && effectiveSelectedGroupIds.length === 0;

  const selectedSectionMetrics = useMemo(
    () =>
      sections.map((sec) => {
        const chosenGroups = sec.groups.filter((g) => effectiveSelectedSet.has(g.id));
        const chosenQuestions = chosenGroups.reduce((sum, g) => sum + g.questionCount, 0);
        const chosenDurationSec = computeScopedSectionDurationSec(sec, chosenGroups, { mode });
        const allowedInSec = sec.groups.filter(
          (g) => !isAssignedPartial || allowedGroupIdSet.has(g.id),
        );
        return {
          section: sec,
          chosenGroups,
          chosenQuestions,
          chosenDurationSec,
          allowedInSec,
          allSelected:
            allowedInSec.length > 0 &&
            allowedInSec.every((g) => effectiveSelectedSet.has(g.id)),
          someSelected: chosenGroups.length > 0,
        };
      }),
    [sections, effectiveSelectedSet, mode, isAssignedPartial, allowedGroupIdSet],
  );

  const hasPartialSingleAudioListeningExam =
    mode === "EXAM" &&
    selectedSectionMetrics.some(
      (m) =>
        m.section.skill === "LISTENING" &&
        m.section.audioMode === "SINGLE" &&
        m.chosenGroups.length > 0 &&
        m.chosenGroups.length < m.section.groups.length,
    );

  const totalSelectedQuestions = selectedSectionMetrics.reduce((sum, m) => sum + m.chosenQuestions, 0);
  const totalSelectedMinutes = Math.round(
    selectedSectionMetrics.reduce((sum, m) => sum + m.chosenDurationSec, 0) / 60,
  );

  function toggleGroupSelection(groupId: string) {
    if (isScopeReadOnly) return;
    if (isAssignedPartial && !allowedGroupIdSet.has(groupId)) return;
    setCustomGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId],
    );
  }

  function toggleSkillSelection(sec: LobbySection) {
    if (isScopeReadOnly) return;
    const secIds = sec.groups
      .map((g) => g.id)
      .filter((id) => !isAssignedPartial || allowedGroupIdSet.has(id));
    if (secIds.length === 0) return;
    const allIn = secIds.every((id) => customGroupIds.includes(id));
    setCustomGroupIds((prev) => {
      if (allIn) {
        return prev.filter((id) => !secIds.includes(id));
      }
      return Array.from(new Set([...prev, ...secIds]));
    });
  }

  const notOpenYet = !isStaff && !canResumeSelected && Boolean(openAt && nowMs < Date.parse(openAt));
  const deadlinePassed = !isStaff && !canResumeSelected && Boolean(dueAt && nowMs > Date.parse(dueAt));
  const attemptsExhausted =
    !isStaff &&
    !canResumeSelected &&
    typeof maxAttempts === "number" &&
    typeof attemptsUsed === "number" &&
    attemptsUsed >= maxAttempts;
  const noModeAvailable = !allowExam && !allowPractice;
  const startBlocked =
    notOpenYet || deadlinePassed || attemptsExhausted || noModeAvailable || noSectionSelected;

  async function handleStart() {
    if (startBlocked || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/ielts/tests/${testId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          assignmentId,
          ...(!canResumeSelected && isPartialSelection
            ? { selectedGroupIds: effectiveSelectedGroupIds }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.ielts.unableToStart);
        return;
      }
      router.push(`/ielts/run/${data.attemptId}`);
    } catch {
      setError(t.ielts.unableToStart);
    } finally {
      setBusy(false);
    }
  }

  const hasListening = selectedSectionMetrics.some(
    (m) => m.section.skill === "LISTENING" && m.someSelected,
  );
  const hasSpeaking = selectedSectionMetrics.some(
    (m) => m.section.skill === "SPEAKING" && m.someSelected,
  );
  const needsDeviceCheck = hasListening || hasSpeaking;
  const sectionsGridClass = showInteractivePicker
    ? sections.length === 1
      ? "mt-4 grid grid-cols-1 gap-3"
      : "mt-4 grid gap-3 sm:grid-cols-2"
    : sections.length === 1
      ? "mt-5 grid grid-cols-1 gap-3 sm:max-w-xs"
      : sections.length === 2
        ? "mt-5 grid gap-3 sm:grid-cols-2"
        : sections.length === 3
          ? "mt-5 grid gap-3 sm:grid-cols-3"
          : "mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card variation="outlined" padding="2rem">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Badge size="small" variation="info">
            {module === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule}
          </Badge>
          {sections.length === 1 && (
            <Badge size="small">
              {t.ielts.singleSkillBadge}
            </Badge>
          )}
          <span className="text-xs font-semibold text-vibe-sub">{t.ielts.preTestCheck}</span>
        </div>
        <Heading level={1} className="text-2xl font-extrabold">
          {title}
        </Heading>
        <Text variation="secondary" fontSize="0.9rem" marginTop="0.5rem" className="block">
          {description}
        </Text>

        {/* Section Scope Bar (Full test vs Select specific sections/parts) */}
        {canCustomizeSections && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-vibe-border pt-4">
            <div className="flex flex-wrap items-center gap-2 font-tabular text-xs text-vibe-sub">
              {isAssignedPartial && !canResumeSelected && (
                <span className="inline-flex items-center rounded-full border border-vibe-border bg-vibe-canvas px-2.5 py-0.5 font-tabular text-[11px] font-semibold text-vibe-secondary">
                  {t.ielts.assignedScopeBadge
                    .replace("{count}", String(allowedGroupIds.length))
                    .replace("{total}", String(allGroupIds.length))}
                </span>
              )}
              <span>
                <strong className="font-semibold text-vibe-ink">
                  {isPartialSelection
                    ? t.ielts.scopeSelectedSummary
                        .replace("{selected}", String(effectiveSelectedGroupIds.length))
                        .replace("{total}", String(allGroupIds.length))
                    : t.ielts.scopeFullTest}
                </strong>
                {" · "}
                {totalSelectedQuestions}{" "}
                {totalSelectedQuestions === 1 ? t.ielts.itemUnitSingular : t.ielts.itemsUnit}
                {" · ~"}
                {totalSelectedMinutes}{" "}
                {totalSelectedMinutes === 1 ? t.ielts.minUnitSingular : t.ielts.minsUnit}
              </span>
            </div>

            {canResumeSelected ? (
              <span className="text-xs font-medium text-vibe-sub">
                {t.ielts.scopeResumeLockedHint}
              </span>
            ) : isExamScopeLocked ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-vibe-sub">
                <Lock className="h-3.5 w-3.5 shrink-0 text-vibe-secondary" />
                <span>{t.ielts.assignedExamScopeLocked}</span>
              </span>
            ) : isAssignedPartial ? (
              effectiveSelectedGroupIds.length < allowedGroupIds.length ? (
                <button
                  type="button"
                  onClick={() => setCustomGroupIds(allowedGroupIds)}
                  className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
                >
                  {t.ielts.scopeSelectAll}
                </button>
              ) : null
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {scopeMode === "CUSTOM" && isPartialSelection && (
                  <button
                    type="button"
                    onClick={() => setCustomGroupIds(allGroupIds)}
                    className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
                  >
                    {t.ielts.scopeSelectAll}
                  </button>
                )}
                <div
                  className="vibe-segmented"
                  role="group"
                  aria-label={t.ielts.scopeSelectSections}
                >
                  <button
                    type="button"
                    aria-pressed={scopeMode === "FULL"}
                    onClick={() => setScopeMode("FULL")}
                    className={`vibe-segmented-btn ${
                      scopeMode === "FULL" ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    {t.ielts.scopeFullTest}
                  </button>
                  <button
                    type="button"
                    aria-pressed={scopeMode === "CUSTOM"}
                    onClick={() => {
                      if (scopeMode !== "CUSTOM") {
                        setCustomGroupIds(allGroupIds);
                        setScopeMode("CUSTOM");
                      }
                    }}
                    className={`vibe-segmented-btn ${
                      scopeMode === "CUSTOM" ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    {t.ielts.scopeSelectSections}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className={sectionsGridClass}>
          {selectedSectionMetrics.map(
            ({
              section: s,
              chosenQuestions,
              chosenDurationSec,
              allowedInSec,
              allSelected,
              someSelected,
            }) => {
              const labelMap: Record<string, string> = {
                LISTENING: t.ielts.skillListening,
                READING: t.ielts.skillReading,
                WRITING: t.ielts.skillWriting,
                SPEAKING: t.ielts.skillSpeaking,
              };
              const unitLabel =
                s.skill === "READING"
                  ? t.ielts.passageUnit
                  : s.skill === "WRITING"
                    ? t.ielts.taskUnit
                    : t.ielts.partUnit;
              const displayMins = Math.round(chosenDurationSec / 60);

              if (!showInteractivePicker) {
                return (
                  <div key={s.skill} className="rounded-xl border border-vibe-border bg-vibe-canvas p-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-vibe-secondary">
                      {labelMap[s.skill] ?? s.skill}
                    </div>
                    <div className="mt-1 font-tabular text-lg font-extrabold">
                      {s.questionCount}{" "}
                      {s.questionCount === 1 ? t.ielts.itemUnitSingular : t.ielts.itemsUnit}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 font-tabular text-xs text-vibe-sub">
                      <Clock className="h-3 w-3" /> {Math.round(s.durationSec / 60)}{" "}
                      {Math.round(s.durationSec / 60) === 1
                        ? t.ielts.minUnitSingular
                        : t.ielts.minsUnit}
                    </div>
                  </div>
                );
              }

              const skillDisabled = isScopeReadOnly || allowedInSec.length === 0;

              return (
                <div
                  key={s.skill}
                  className={`rounded-xl border p-3.5 transition ${
                    someSelected
                      ? "border-vibe-primary/50 bg-vibe-canvas"
                      : "border-vibe-border bg-vibe-canvas/60 opacity-75"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-pressed={allSelected}
                      disabled={skillDisabled}
                      onClick={() => toggleSkillSelection(s)}
                      className="flex min-h-[40px] min-w-0 items-center gap-2 text-left disabled:cursor-default sm:min-h-0"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                          allSelected
                            ? "border-vibe-primary bg-vibe-primary text-white"
                            : someSelected
                              ? "border-vibe-primary bg-[var(--vibe-primary-soft,rgba(29,78,137,0.16))] text-vibe-brand"
                              : "border-vibe-border bg-vibe-surface"
                        }`}
                      >
                        {someSelected && <Check className="h-3 w-3" />}
                      </span>
                      <span className="text-xs font-bold uppercase tracking-wider text-vibe-secondary">
                        {labelMap[s.skill] ?? s.skill}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 font-tabular text-xs text-vibe-sub">
                      <span className="font-semibold text-vibe-ink">
                        {chosenQuestions}{" "}
                        {chosenQuestions === 1 ? t.ielts.itemUnitSingular : t.ielts.itemsUnit}
                      </span>
                      {someSelected && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {displayMins}{" "}
                          {displayMins === 1 ? t.ielts.minUnitSingular : t.ielts.minsUnit}
                        </span>
                      )}
                    </div>
                  </div>

                  {s.groups.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {s.groups.map((grp, gi) => {
                        const checked = effectiveSelectedSet.has(grp.id);
                        const isAllowed = !isAssignedPartial || allowedGroupIdSet.has(grp.id);
                        const fallbackTitle = `${unitLabel} ${gi + 1}`;
                        const grpLabel = grp.title.trim() || fallbackTitle;
                        return (
                          <button
                            key={grp.id}
                            type="button"
                            aria-pressed={checked}
                            disabled={isScopeReadOnly || !isAllowed}
                            onClick={() => toggleGroupSelection(grp.id)}
                            className={`vibe-pill disabled:cursor-default ${
                              checked ? "vibe-pill-active" : ""
                            } ${!isAllowed ? "opacity-45" : ""}`}
                          >
                            <span className="max-w-[200px] truncate">{grpLabel}</span>
                            <span className="font-mono font-tabular text-[11px] opacity-80">
                              ({grp.questionCount})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            },
          )}
        </div>

        {hasPartialSingleAudioListeningExam && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-800 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-200"
          >
            <Volume2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{t.ielts.singleAudioExamFullOnly}</span>
          </div>
        )}

        {noSectionSelected && (
          <div role="alert" className="mt-3 text-xs font-semibold text-red-600 dark:text-red-400">
            {t.ielts.scopeSelectAtLeastOne}
          </div>
        )}
      </Card>

      <div className={`grid gap-5 ${needsDeviceCheck && !noModeAvailable ? "md:grid-cols-2" : ""}`}>
        {!noModeAvailable && (
          <Card variation="outlined" padding="1.5rem">
            <Heading level={5} className="mb-3 font-bold">
              {t.ielts.selectMode}
            </Heading>
            <div className={`gap-3 ${needsDeviceCheck ? "space-y-3" : "grid sm:grid-cols-2"}`}>
              {allowExam && (
                <button
                  type="button"
                  aria-pressed={mode === "EXAM"}
                  onClick={() => setMode("EXAM")}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    mode === "EXAM"
                      ? "border-vibe-primary bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))]"
                      : "border-vibe-border bg-vibe-canvas hover:border-vibe-border-strong"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold">{t.ielts.examMode}</span>
                      {resumableModes.includes("EXAM") && (
                        <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                          {t.ielts.lobbyInProgressBadge}
                        </Badge>
                      )}
                    </div>
                    <ShieldCheck className="h-4 w-4 shrink-0 text-vibe-brand" />
                  </div>
                  <p className="mt-1 text-xs text-vibe-sub">
                    {hasListening ? t.ielts.examModeDesc : t.ielts.examModeNoListeningDesc}
                  </p>
                  {lockSections && (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-amber-300/70 bg-amber-50/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200">
                      <Lock className="h-3 w-3 shrink-0" />
                      <span>{t.ielts.lobbyOneWayLockRule}</span>
                    </div>
                  )}
                </button>
              )}
              {allowPractice && (
                <button
                  type="button"
                  aria-pressed={mode === "PRACTICE"}
                  onClick={() => setMode("PRACTICE")}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    mode === "PRACTICE"
                      ? "border-vibe-teal bg-vibe-teal/10"
                      : "border-vibe-border bg-vibe-canvas hover:border-vibe-border-strong"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold">{t.ielts.practiceMode}</span>
                      {resumableModes.includes("PRACTICE") && (
                        <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                          {t.ielts.lobbyInProgressBadge}
                        </Badge>
                      )}
                    </div>
                    <Play className="h-4 w-4 shrink-0 text-vibe-secondary" />
                  </div>
                  <p className="mt-1 text-xs text-vibe-sub">
                    {hasListening ? t.ielts.practiceModeDesc : t.ielts.practiceModeNoListeningDesc}
                  </p>
                </button>
              )}
            </div>
          </Card>
        )}

        {needsDeviceCheck && (
          <Card variation="outlined" padding="1.5rem">
            <Heading level={5} className="mb-3 font-bold">
              {hasListening && hasSpeaking
                ? t.ielts.soundMicCheck
                : hasListening
                  ? t.ielts.soundCheckTitle
                  : t.ielts.micCheckTitle}
            </Heading>
            <Flex direction="column" gap="0.75rem">
              {hasListening && (
                <div className="space-y-2 rounded-xl border border-vibe-border bg-vibe-canvas p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2 text-xs font-semibold">
                      <Volume2 className="h-4 w-4 shrink-0 text-vibe-brand" />
                      <span>
                        {soundStatus === "confirmed"
                          ? t.ielts.speakerReady
                          : t.ielts.speakerPrompt}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void playTestChime()}
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        {soundStatus === "confirmed" && (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                        {t.ielts.playChime}
                      </button>
                      {soundStatus === "played" && (
                        <button
                          type="button"
                          onClick={() => setSoundStatus("confirmed")}
                          className="vibe-btn-primary vibe-btn-sm"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t.ielts.lobbySoundConfirmBtn}
                        </button>
                      )}
                    </div>
                  </div>
                  {soundStatus === "error" && (
                    <div role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
                      {t.ielts.lobbySoundFailedError}
                    </div>
                  )}
                </div>
              )}
              {hasSpeaking && (
                <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2 text-xs font-semibold">
                      <Mic className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        {micStatus === "ok"
                          ? t.ielts.micReady
                          : micStatus === "denied"
                            ? t.ielts.micDenied
                            : t.ielts.micPrompt}
                      </span>
                    </div>
                    <Button size="small" onClick={checkMicrophone}>
                      {t.ielts.testMic}
                    </Button>
                  </div>
                  {micStatus === "ok" && (
                    <progress
                      className="vibe-progress mt-2 w-full"
                      value={micLevel}
                      max={100}
                      aria-label={t.ielts.micCheckTitle}
                      style={{ "--progress-bar-fill": "#10b981" } as React.CSSProperties}
                    />
                  )}
                </div>
              )}
            </Flex>
          </Card>
        )}
      </div>

      {(openAt || dueAt || typeof maxAttempts === "number") && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-vibe-border bg-vibe-surface px-4 py-3 text-xs text-vibe-sub">
          {openAt && (
            <span>
              {t.exercises.opensAtPrefix}: <strong className="text-vibe-ink">{formatDateTime(openAt, locale)}</strong>
            </span>
          )}
          {dueAt && (
            <span>
              {t.classrooms.duePrefix}: <strong className="text-vibe-ink">{formatDateTime(dueAt, locale)}</strong>
            </span>
          )}
          {typeof maxAttempts === "number" && (
            <span>
              {t.classrooms.attemptsUnit}:{" "}
              <strong className="font-mono font-tabular text-vibe-ink">
                {attemptsUsed ?? 0}/{maxAttempts}
              </strong>
            </span>
          )}
        </div>
      )}

      {notOpenYet && <Alert variation="warning">{t.ielts.notOpenYet}</Alert>}
      {!notOpenYet && deadlinePassed && <Alert variation="error">{t.ielts.deadlinePassed}</Alert>}
      {!notOpenYet && !deadlinePassed && attemptsExhausted && (
        <Alert variation="warning">
          {t.ielts.attemptsExhaustedMsg} ({attemptsUsed}/{maxAttempts})
        </Alert>
      )}
      {!notOpenYet && !deadlinePassed && noModeAvailable && (
        <Alert variation="warning">{t.ielts.noModesEnabled}</Alert>
      )}
      {error && <Alert variation="error">{error}</Alert>}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {dictationHref && (
          <Link href={dictationHref} className="vibe-btn-secondary vibe-btn-lg">
            <Headphones className="h-4 w-4" /> {t.dictation.practiceBtn}
          </Link>
        )}
        <button
          type="button"
          disabled={startBlocked || busy}
          onClick={handleStart}
          className="vibe-btn-primary vibe-btn-lg"
        >
          {busy
            ? t.ielts.startingExam
            : canResumeSelected
              ? mode === "EXAM"
                ? t.ielts.resumeExam
                : t.ielts.resumePractice
              : mode === "EXAM"
                ? t.ielts.beginExam
                : t.ielts.beginPractice}
        </button>
      </div>
    </div>
  );
}

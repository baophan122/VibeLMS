"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Flex, Heading, Text } from "@aws-amplify/ui-react";
import { Volume2, Mic, ShieldCheck, Play, CheckCircle2, Clock, Headphones, Lock } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateTime } from "@/lib/utils";

export function TestLobbyClient({
  testId,
  assignmentId,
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
  dictationHref = null,
  sections,
}: {
  testId: string;
  assignmentId: string | null;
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
  dictationHref?: string | null;
  sections: Array<{ skill: string; durationSec: number; questionCount: number }>;
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [mode, setMode] = useState<"EXAM" | "PRACTICE">(() => {
    if (resumableModes.includes("EXAM") && allowExam) return "EXAM";
    if (resumableModes.includes("PRACTICE") && allowPractice) return "PRACTICE";
    return allowExam ? "EXAM" : "PRACTICE";
  });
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
  const notOpenYet = !isStaff && !canResumeSelected && Boolean(openAt && nowMs < Date.parse(openAt));
  const deadlinePassed = !isStaff && !canResumeSelected && Boolean(dueAt && nowMs > Date.parse(dueAt));
  const attemptsExhausted =
    !isStaff &&
    !canResumeSelected &&
    typeof maxAttempts === "number" &&
    typeof attemptsUsed === "number" &&
    attemptsUsed >= maxAttempts;
  const noModeAvailable = !allowExam && !allowPractice;
  const startBlocked = notOpenYet || deadlinePassed || attemptsExhausted || noModeAvailable;

  async function handleStart() {
    if (startBlocked || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/ielts/tests/${testId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, assignmentId }),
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

  const hasListening = sections.some((s) => s.skill === "LISTENING");
  const hasSpeaking = sections.some((s) => s.skill === "SPEAKING");
  const needsDeviceCheck = hasListening || hasSpeaking;
  const sectionsGridClass =
    sections.length === 1
      ? "mt-6 grid grid-cols-1 gap-3 sm:max-w-xs"
      : sections.length === 2
        ? "mt-6 grid gap-3 sm:grid-cols-2"
        : sections.length === 3
          ? "mt-6 grid gap-3 sm:grid-cols-3"
          : "mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4";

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

        <div className={sectionsGridClass}>
          {sections.map((s) => {
            const labelMap: Record<string, string> = {
              LISTENING: t.ielts.skillListening,
              READING: t.ielts.skillReading,
              WRITING: t.ielts.skillWriting,
              SPEAKING: t.ielts.skillSpeaking,
            };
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
          })}
        </div>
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

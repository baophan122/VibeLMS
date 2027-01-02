"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Badge, Button } from "@aws-amplify/ui-react";
import {
  Headphones,
  BookOpen,
  PenTool,
  Mic,
  Flag,
  Highlighter,
  Sun,
  Moon,
  Send,
  Clock,
  Check,
  Lock,
  StickyNote,
  Volume2,
  AlertCircle,
  Save,
  Bookmark,
  LogOut,
  ChevronLeft,
  ChevronRight,
  X,
  MoreVertical,
  HelpCircle,
} from "lucide-react";
import { VibeZoomableImage } from "@/components/media/VibeImageLightbox";

const SpeakingRecorder = dynamic(
  () => import("./SpeakingRecorder").then((m) => m.SpeakingRecorder),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton mt-3 h-20 w-full" />,
  },
);
const PracticeListeningPlayer = dynamic(
  () => import("./PracticeListeningPlayer").then((m) => m.PracticeListeningPlayer),
  {
    ssr: false,
    loading: () => (
      <div className="h-14 border-b border-vibe-border bg-[var(--vibe-primary-soft,rgba(29,78,137,0.06))]" />
    ),
  },
);
import {
  ActiveMarkFloatingPopover,
  NotesAndBookmarksDrawer,
  SelectionFloatingTooltip,
  computePopoverCoords,
  type ActiveMarkPopoverState,
  type SelectionTooltipState,
} from "./PassageMarkOverlay";
import { ModalDialog } from "@/components/ui";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { useVibeColorMode } from "@/components/providers/AmplifyThemeProvider";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { formatCountdown, getRemainingSeconds } from "@/lib/ielts/timer";
import { countWords } from "@/lib/ielts/answer-grader";
import { isSectionLockedBack } from "@/lib/ielts/exam-policy";
import {
  normalizePassageMarks,
  slicePassageMarks,
  type HighlightColor,
  type PassageMark,
} from "@/lib/ielts/passage-marks";

interface ExamQuestion {
  id: string;
  questionNumber: number | null;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string } | string>;
  maxWords: number | null;
  points: number;
}

function normalizeQuestionOptions(
  options: Array<{ key: string; label: string } | string> | undefined,
): Array<{ key: string; label: string }> {
  if (!Array.isArray(options)) return [];
  return options.map((opt) =>
    typeof opt === "string"
      ? { key: opt, label: opt }
      : { key: String(opt?.key ?? ""), label: String(opt?.label ?? "") },
  );
}

interface ExamGroup {
  id: string;
  title: string;
  instructions: string;
  passageText: string | null;
  mediaFile: { id: string; originalName: string; mimeType: string } | null;
  audioFile?: { id: string; originalName: string; hasSyncedTranscript?: boolean } | null;
  promptMeta: {
    minWords?: number;
    recommendedMinutes?: number;
    prepSec?: number;
    talkSec?: number;
    part?: number;
  } | null;
  questions: ExamQuestion[];
}

interface ExamSection {
  id: string;
  skill: "LISTENING" | "READING" | "WRITING" | "SPEAKING";
  durationSec: number;
  audioMode?: "SINGLE" | "PER_SECTION";
  audioFile: { id: string; originalName: string; hasSyncedTranscript?: boolean } | null;
  instructions: string;
  transcript?: string | null;
  groups: ExamGroup[];
}

interface ResponseState {
  responseText: string;
  selectedOptions: string[];
  fileAssetId: string | null;
  fileName: string | null;
  flagged: boolean;
}

const SKILL_META = {
  LISTENING: { label: "Listening", icon: Headphones },
  READING: { label: "Reading", icon: BookOpen },
  WRITING: { label: "Writing", icon: PenTool },
  SPEAKING: { label: "Speaking", icon: Mic },
};

interface SectionBudget {
  skill: ExamSection["skill"];
  durationSec: number;
}

function computeSectionRemainingMap(
  sectionBudgets: SectionBudget[],
  sectionDeadlines: Record<string, string> | undefined,
  activeKey: ExamSection["skill"],
  nowMs: number,
  fallbackPrev?: Record<string, number>,
  elapsedFallbackSec = 0,
): Record<string, number> {
  const map: Record<string, number> = {};
  let prevDeadlineMs: number | null = null;
  for (const s of sectionBudgets) {
    const deadlineIso = sectionDeadlines?.[s.skill];
    if (deadlineIso) {
      const deadlineMs = new Date(deadlineIso).getTime();
      if (Number.isFinite(deadlineMs)) {
        const windowStartMs = prevDeadlineMs != null ? Math.max(nowMs, prevDeadlineMs) : nowMs;
        const rem = Math.max(0, Math.floor((deadlineMs - windowStartMs) / 1000));
        map[s.skill] = Math.min(s.durationSec, rem);
        prevDeadlineMs = deadlineMs;
        continue;
      }
    }
    const prevVal = fallbackPrev?.[s.skill] ?? s.durationSec;
    map[s.skill] = s.skill === activeKey ? Math.max(0, prevVal - elapsedFallbackSec) : prevVal;
  }
  return map;
}

const ExamCountdownClock = memo(function ExamCountdownClock({
  activeSkill,
  sectionBudgets,
  expiresAt,
  initialNowMs,
  sectionDeadlines,
  onExpire,
  onSectionExpire,
}: {
  activeSkill: ExamSection["skill"];
  sectionBudgets: SectionBudget[];
  expiresAt: string | null;
  initialNowMs?: number;
  sectionDeadlines?: Record<string, string>;
  onExpire: () => void;
  onSectionExpire: (skill: ExamSection["skill"]) => void;
}) {
  const activeSkillRef = useRef(activeSkill);
  useEffect(() => {
    activeSkillRef.current = activeSkill;
  }, [activeSkill]);

  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  const onSectionExpireRef = useRef(onSectionExpire);
  useEffect(() => {
    onSectionExpireRef.current = onSectionExpire;
  }, [onSectionExpire]);

  const expireFiredRef = useRef(false);
  const expiredSkillsReportedRef = useRef<Set<string>>(new Set());

  const [clockOffsetMs] = useState<number>(() =>
    initialNowMs != null && Number.isFinite(initialNowMs) ? initialNowMs - Date.now() : 0,
  );

  const [remainingSec, setRemainingSec] = useState<number | null>(() =>
    getRemainingSeconds(expiresAt, Date.now() + clockOffsetMs),
  );
  const [sectionRemainingBySkill, setSectionRemainingBySkill] = useState<Record<string, number>>(
    () =>
      computeSectionRemainingMap(
        sectionBudgets,
        sectionDeadlines,
        activeSkill,
        Date.now() + clockOffsetMs,
      ),
  );

  const sectionRemainingSec = useMemo(() => {
    const budget = sectionRemainingBySkill[activeSkill];
    if (budget == null) return null;
    return remainingSec != null ? Math.min(budget, remainingSec) : budget;
  }, [sectionRemainingBySkill, activeSkill, remainingSec]);

  useEffect(() => {
    if (sectionRemainingSec === 0 && !expiredSkillsReportedRef.current.has(activeSkill)) {
      expiredSkillsReportedRef.current.add(activeSkill);
      onSectionExpireRef.current(activeSkill);
    }
  }, [sectionRemainingSec, activeSkill]);

  // Authoritative server-synced wall-clock countdown timer (drift-free when tab is throttled)
  useEffect(() => {
    if (!expiresAt) return;
    let lastTickMs = Date.now() + clockOffsetMs;
    let interval: ReturnType<typeof setInterval> | null = null;
    const syncTimers = () => {
      const nowMs = Date.now() + clockOffsetMs;
      const elapsedSec = Math.max(0, Math.floor((nowMs - lastTickMs) / 1000));
      if (elapsedSec > 0) {
        lastTickMs += elapsedSec * 1000;
      }
      const rem = getRemainingSeconds(expiresAt, nowMs);
      setRemainingSec(rem);
      setSectionRemainingBySkill((prev) =>
        computeSectionRemainingMap(
          sectionBudgets,
          sectionDeadlines,
          activeSkillRef.current,
          nowMs,
          prev,
          elapsedSec,
        ),
      );
      if (rem === 0 && !expireFiredRef.current) {
        expireFiredRef.current = true;
        if (interval) clearInterval(interval);
        onExpireRef.current();
      }
    };
    syncTimers();
    if (expireFiredRef.current) return;
    interval = setInterval(syncTimers, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncTimers();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (interval) clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [expiresAt, sectionBudgets, sectionDeadlines, clockOffsetMs]);

  const timerTone =
    remainingSec == null
      ? ""
      : remainingSec < 120
        ? "bg-red-600 text-white animate-pulse-soft"
        : remainingSec < 600
          ? "bg-amber-500 text-white"
          : "vibe-brand-bg";

  return (
    <div className="flex items-center gap-1.5">
      {sectionBudgets.length > 1 && sectionRemainingSec != null && (
        <div
          className={`font-tabular hidden items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold md:flex ${
            sectionRemainingSec === 0
              ? "border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
              : "border-vibe-border bg-vibe-canvas text-vibe-sub"
          }`}
        >
          {activeSkill.slice(0, 1)}: {formatCountdown(sectionRemainingSec)}
        </div>
      )}
      <div
        className={`font-tabular flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-xs font-bold sm:px-3 sm:text-sm ${timerTone}`}
      >
        <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        {formatCountdown(remainingSec)}
      </div>
    </div>
  );
});

const ExamListeningProgressBar = memo(function ExamListeningProgressBar({
  audioRef,
  variant = "bar",
  active = true,
  completed = false,
  completedLabel,
  idleLabel = "00:00",
  ariaLabel,
}: {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  variant?: "bar" | "timeOnly";
  active?: boolean;
  completed?: boolean;
  completedLabel?: string;
  idleLabel?: string;
  ariaLabel?: string;
}) {
  const [progress, setProgress] = useState({ current: 0, duration: 0 });

  useEffect(() => {
    if (!active) {
      setProgress({ current: 0, duration: 0 });
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    const sync = () => {
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      const cur = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      setProgress((prev) =>
        Math.floor(prev.current) === Math.floor(cur) &&
        Math.floor(prev.duration) === Math.floor(dur) &&
        Math.abs(prev.current - cur) < 0.2
          ? prev
          : { current: cur, duration: dur },
      );
    };
    const onEnded = () => {
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      setProgress({ current: dur, duration: dur });
    };
    sync();
    el.addEventListener("timeupdate", sync);
    el.addEventListener("loadedmetadata", sync);
    el.addEventListener("durationchange", sync);
    el.addEventListener("ended", onEnded);
    return () => {
      el.removeEventListener("timeupdate", sync);
      el.removeEventListener("loadedmetadata", sync);
      el.removeEventListener("durationchange", sync);
      el.removeEventListener("ended", onEnded);
    };
  }, [audioRef, active]);

  if (variant === "timeOnly") {
    return (
      <span className="font-mono font-tabular text-[11px] text-vibe-sub">
        {formatCountdown(progress.current)}/{formatCountdown(progress.duration)}
      </span>
    );
  }

  const pct = active
    ? progress.duration > 0
      ? Math.min(100, (progress.current / progress.duration) * 100)
      : 0
    : completed
      ? 100
      : 0;

  const showCompletedText = !active && completed && Boolean(completedLabel);

  return (
    <div className="flex flex-1 items-center gap-2">
      <progress
        className="vibe-progress flex-1"
        value={Math.round(pct)}
        max={100}
        aria-label={ariaLabel}
      />
      {showCompletedText ? (
        <span className="font-tabular text-[11px] font-semibold text-vibe-sub">
          {completedLabel}
        </span>
      ) : (
        <span className="font-mono font-tabular text-[11px] font-semibold text-vibe-sub">
          {active
            ? `${formatCountdown(progress.current)}/${formatCountdown(progress.duration)}`
            : idleLabel}
        </span>
      )}
    </div>
  );
});

export function ExamRunnerClient({
  attemptId,
  testId,
  testTitle,
  module,
  mode,
  enableExamNotes = true,
  enableVocabSection = true,
  isRevision = false,
  lockSections = false,
  expiresAt,
  initialNowMs,
  sectionDeadlines,
  initialSkill,
  sections,
  initialResponses,
  initialHighlights,
  initialAudioPlayed = false,
  initialPlayedGroupIds = [],
}: {
  attemptId: string;
  testId?: string;
  testTitle: string;
  module: string;
  mode: "EXAM" | "PRACTICE";
  enableExamNotes?: boolean;
  enableVocabSection?: boolean;
  isRevision?: boolean;
  lockSections?: boolean;
  expiresAt: string | null;
  initialNowMs?: number;
  sectionDeadlines?: Record<string, string>;
  initialSkill: "LISTENING" | "READING" | "WRITING" | "SPEAKING";
  sections: ExamSection[];
  initialResponses: Record<string, ResponseState>;
  initialHighlights: unknown[];
  initialAudioPlayed?: boolean;
  initialPlayedGroupIds?: string[];
}) {
  const router = useRouter();
  const { colorMode, toggleColorMode } = useVibeColorMode();
  const { t, locale } = useLocale();

  const safeInitialSkill = useMemo(
    () =>
      sections.some((s) => s.skill === initialSkill)
        ? initialSkill
        : (sections[0]?.skill ?? initialSkill),
    [sections, initialSkill],
  );
  const [activeSkill, setActiveSkill] = useState(safeInitialSkill);
  const [activeGroupIdx, setActiveGroupIdx] = useState(0);
  const [responses, setResponses] = useState<Record<string, ResponseState>>(initialResponses);
  const [highlights, setHighlights] = useState<PassageMark[]>(() =>
    normalizePassageMarks(initialHighlights),
  );
  const [hlColor, setHlColor] = useState<HighlightColor>("yellow");
  const [selectionTooltip, setSelectionTooltip] = useState<SelectionTooltipState | null>(null);
  const [activeMarkPopover, setActiveMarkPopover] = useState<ActiveMarkPopoverState | null>(null);
  const [pulseMarkId, setPulseMarkId] = useState<string | null>(null);
  const [vocabToast, setVocabToast] = useState<{ text: string; kind: "success" | "error" } | null>(null);
  const passageContainerRef = useRef<HTMLDivElement>(null);

  const [fontScale, setFontScale] = useState<"normal" | "lg" | "xl">("normal");
  const [spellCheck, setSpellCheck] = useState(mode === "PRACTICE");
  const [writingChecks, setWritingChecks] = useState<Record<string, boolean>>({});
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "dirty" | "error">("saved");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [pendingSkillSwitch, setPendingSkillSwitch] = useState<
    "LISTENING" | "READING" | "WRITING" | "SPEAKING" | null
  >(null);
  const [switchingSkill, setSwitchingSkill] = useState(false);
  const pendingMarkJumpRef = useRef<{ groupIdx: number; markId: string } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [focusedQIdx, setFocusedQIdx] = useState(0);

  // Split-pane & mobile view
  const [splitPct, setSplitPct] = useState(50);
  const [mobilePane, setMobilePane] = useState<"passage" | "questions">("passage");
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const splitDragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      splitDragCleanupRef.current?.();
      splitDragCleanupRef.current = null;
    };
  }, []);

  // Notes & Bookmarks Drawer
  const [notesOpen, setNotesOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const [drawerTab, setDrawerTab] = useState<"bookmarks" | "highlights" | "scratchpad">("bookmarks");

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileMenuOpen]);
  const [scratchpad, setScratchpad] = useState("");
  const [expiredSkills, setExpiredSkills] = useState<Record<string, boolean>>({});
  const sectionBudgets = useMemo<SectionBudget[]>(
    () => sections.map((s) => ({ skill: s.skill, durationSec: s.durationSec })),
    [sections],
  );
  const normalizedOptionsByQuestionId = useMemo(() => {
    const map = new Map<string, Array<{ key: string; label: string }>>();
    for (const s of sections) {
      for (const g of s.groups) {
        for (const q of g.questions) {
          map.set(q.id, normalizeQuestionOptions(q.options));
        }
      }
    }
    return map;
  }, [sections]);

  // Listening audio tracking (persisted server-side in EXAM mode)
  const [audioPlayed, setAudioPlayed] = useState(initialAudioPlayed);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioVolume, setAudioVolume] = useState(1);
  const audioRef = useRef<HTMLAudioElement>(null);

  // Per-section Listening audio tracking (EXAM mode)
  const [playedGroupIds, setPlayedGroupIds] = useState<string[]>(initialPlayedGroupIds);
  const [playingGroupId, setPlayingGroupId] = useState<string | null>(null);
  const [playingGroupTitle, setPlayingGroupTitle] = useState<string | null>(null);
  const [groupAudioLoadingId, setGroupAudioLoadingId] = useState<string | null>(null);
  const groupAudioRef = useRef<HTMLAudioElement>(null);
  const [activeSpeakingIds, setActiveSpeakingIds] = useState<Record<string, boolean>>({});
  const hasActiveSpeaking = Object.values(activeSpeakingIds).some(Boolean);
  const [dismissedTimeoutSkills, setDismissedTimeoutSkills] = useState<Record<string, boolean>>({});
  const [exiting, setExiting] = useState(false);

  // Ref mirrors to prevent stale closures in autosave / visibilitychange / auto-submit
  const dirtyVersionRef = useRef<Map<string, number>>(new Map());
  const nextDirtyVersionRef = useRef(1);
  const highlightsDirtyRef = useRef(false);
  const highlightsVersionRef = useRef(0);
  const localSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittedRef = useRef(false);
  const exitingRef = useRef(false);
  const committedSkillRef = useRef(safeInitialSkill);
  const saveInFlightRef = useRef<Promise<boolean> | null>(null);
  const latestRef = useRef({ activeSkill, responses, highlights, audioPlayed, playedGroupIds });
  useEffect(() => {
    latestRef.current = { activeSkill, responses, highlights, audioPlayed, playedGroupIds };
  }, [activeSkill, responses, highlights, audioPlayed, playedGroupIds]);

  useEffect(() => {
    setFocusedQIdx(0);
    setSelectionTooltip(null);
    setActiveMarkPopover(null);
  }, [activeSkill, activeGroupIdx]);

  const orderedSkills = useMemo(() => sections.map((s) => s.skill), [sections]);
  const listeningSection = useMemo(
    () => sections.find((s) => s.skill === "LISTENING") ?? null,
    [sections],
  );

  const currentSection = useMemo(
    () => sections.find((s) => s.skill === activeSkill) ?? sections[0],
    [sections, activeSkill],
  );
  const activeGroup = currentSection.groups[activeGroupIdx] ?? currentSection.groups[0];

  // Hydrate optional localStorage backups on mount (only unsaved dirty entries override DB values)
  useEffect(() => {
    try {
      const backup = window.localStorage.getItem(`vibelms-attempt-${attemptId}`);
      if (backup) {
        const parsed = JSON.parse(backup) as
          | { dirty?: Record<string, ResponseState> }
          | Record<string, ResponseState>;
        const dirtyEntries: Record<string, ResponseState> =
          parsed && typeof parsed === "object" && "dirty" in parsed && parsed.dirty
            ? (parsed.dirty as Record<string, ResponseState>)
            : (parsed as Record<string, ResponseState>);
        const restoredKeys = Object.keys(dirtyEntries);
        if (restoredKeys.length > 0) {
          for (const key of restoredKeys) {
            dirtyVersionRef.current.set(key, nextDirtyVersionRef.current++);
          }
          setResponses((prev) => ({ ...prev, ...dirtyEntries }));
          setSaveStatus("dirty");
        }
      }
      const pad = window.localStorage.getItem(`vibelms-notes-${attemptId}`);
      if (pad) setScratchpad(pad);
    } catch {
      // Ignore storage errors
    }
    return () => {
      if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
    };
  }, [attemptId]);

  const skillByQuestionId = useMemo(() => {
    const map = new Map<string, ExamSection["skill"]>();
    for (const s of sections) {
      for (const g of s.groups) {
        for (const q of g.questions) {
          map.set(q.id, s.skill);
        }
      }
    }
    return map;
  }, [sections]);

  const flushSave = useCallback(
    async (
      forceAll = false,
      nextSkillOverride?: ExamSection["skill"],
    ): Promise<boolean> => {
      if (submittedRef.current) return true;
      if (saveInFlightRef.current) {
        await saveInFlightRef.current;
        if (submittedRef.current) return true;
      }
      const run = (async (): Promise<boolean> => {
        const {
          activeSkill: curSkill,
          responses: curResp,
          highlights: curHl,
          audioPlayed: curAudioPlayed,
          playedGroupIds: curPlayedGroupIds,
        } = latestRef.current;
        const targetSkill = nextSkillOverride ?? curSkill;
        const rawKeys = forceAll ? Object.keys(curResp) : [...dirtyVersionRef.current.keys()];
        const keys = rawKeys.filter((qId) => {
          const qSkill = skillByQuestionId.get(qId) ?? curSkill;
          return !isSectionLockedBack({
            orderedSkills,
            currentSkill: committedSkillRef.current,
            targetSkill: qSkill,
            lockSections,
            mode,
          });
        });
        const sentVersions = new Map<string, number | undefined>();
        for (const k of keys) {
          sentVersions.set(k, dirtyVersionRef.current.get(k));
        }
        const includeHighlights = forceAll || highlightsDirtyRef.current;
        const sentHlVersion = highlightsVersionRef.current;
        setSaveStatus("saving");
        try {
          const payloadResponses = keys.map((qId) => {
            const r = curResp[qId];
            return {
              questionId: qId,
              skill: skillByQuestionId.get(qId) ?? curSkill,
              responseText: r?.responseText ?? "",
              selectedOptions: r?.selectedOptions ?? [],
              fileAssetId: r?.fileAssetId ?? null,
              flagged: r?.flagged ?? false,
            };
          });

          const res = await fetch(`/api/ielts/attempts/${attemptId}/save`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              currentSkill: targetSkill,
              ...(includeHighlights ? { highlights: curHl } : {}),
              ...(curAudioPlayed ? { listeningAudioPlayed: true as const } : {}),
              ...(curPlayedGroupIds.length > 0 ? { listeningPlayedGroupIds: curPlayedGroupIds } : {}),
              responses: payloadResponses,
            }),
          });
          if (res.ok) {
            for (const k of keys) {
              const sentVer = sentVersions.get(k);
              if (sentVer !== undefined && dirtyVersionRef.current.get(k) === sentVer) {
                dirtyVersionRef.current.delete(k);
              }
            }
            if (includeHighlights && highlightsVersionRef.current === sentHlVersion) {
              highlightsDirtyRef.current = false;
            }
            committedSkillRef.current = targetSkill;
            const skillChangedMidFlight =
              !nextSkillOverride && latestRef.current.activeSkill !== targetSkill;
            const hasRemainingDirty =
              dirtyVersionRef.current.size > 0 ||
              highlightsDirtyRef.current ||
              skillChangedMidFlight;
            if (dirtyVersionRef.current.size === 0) {
              try {
                window.localStorage.removeItem(`vibelms-attempt-${attemptId}`);
              } catch {
                // Ignore storage errors
              }
            } else {
              try {
                const remainingPayload: Record<string, ResponseState> = {};
                for (const k of dirtyVersionRef.current.keys()) {
                  const item = latestRef.current.responses[k];
                  if (item) remainingPayload[k] = item;
                }
                if (Object.keys(remainingPayload).length > 0) {
                  window.localStorage.setItem(
                    `vibelms-attempt-${attemptId}`,
                    JSON.stringify({ dirty: remainingPayload }),
                  );
                }
              } catch {
                // Ignore storage errors
              }
            }
            setSaveStatus(hasRemainingDirty ? "dirty" : "saved");
            return true;
          } else {
            setSaveStatus("error");
            return false;
          }
        } catch {
          setSaveStatus("error");
          return false;
        }
      })();
      saveInFlightRef.current = run;
      try {
        return await run;
      } finally {
        if (saveInFlightRef.current === run) {
          saveInFlightRef.current = null;
        }
      }
    },
    [attemptId, skillByQuestionId, orderedSkills, lockSections, mode],
  );

  // Debounced autosave
  useEffect(() => {
    if (saveStatus !== "dirty") return;
    const timer = setTimeout(() => {
      flushSave(false);
    }, 2200);
    return () => clearTimeout(timer);
  }, [saveStatus, flushSave]);

  // Flush on tab switch / visibility change
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden" && !submittedRef.current) {
        flushSave(false);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [flushSave]);

  const executeSubmit = useCallback(async (isAutoSubmit = false) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitError(null);
    setSubmitting(true);
    try {
      // Wait for any in-flight autosave to settle so committedSkillRef is authoritative
      if (saveInFlightRef.current) {
        await saveInFlightRef.current;
      }
      const {
        activeSkill: curSkill,
        responses: curResp,
        highlights: curHl,
        audioPlayed: curAudioPlayed,
        playedGroupIds: curPlayedGroupIds,
      } = latestRef.current;
      const saveRes = await fetch(`/api/ielts/attempts/${attemptId}/save`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentSkill: curSkill,
          highlights: curHl,
          ...(curAudioPlayed ? { listeningAudioPlayed: true as const } : {}),
          ...(curPlayedGroupIds.length > 0 ? { listeningPlayedGroupIds: curPlayedGroupIds } : {}),
          responses: Object.entries(curResp)
            .filter(([questionId]) => {
              const qSkill = skillByQuestionId.get(questionId) ?? curSkill;
              return !isSectionLockedBack({
                orderedSkills,
                currentSkill: committedSkillRef.current,
                targetSkill: qSkill,
                lockSections,
                mode,
              });
            })
            .map(([questionId, r]) => ({
              questionId,
              skill: skillByQuestionId.get(questionId) ?? curSkill,
              responseText: r.responseText,
              selectedOptions: r.selectedOptions,
              fileAssetId: r.fileAssetId,
              flagged: r.flagged,
            })),
        }),
      });
      if (saveRes.ok) {
        committedSkillRef.current = curSkill;
      } else if (!isAutoSubmit && saveRes.status !== 409) {
        // If save returns 409 (e.g. server clock expired), still proceed to /submit so the student is not deadlocked.
        submittedRef.current = false;
        setSubmitting(false);
        setSubmitError(t.ielts.submitFailed);
        return;
      }
      const res = await fetch(`/api/ielts/attempts/${attemptId}/submit`, { method: "POST" });
      if (res.ok) {
        setReviewModalOpen(false);
        window.localStorage.removeItem(`vibelms-attempt-${attemptId}`);
        window.localStorage.removeItem(`vibelms-notes-${attemptId}`);
        router.push(`/ielts/attempts/${attemptId}/report`);
        router.refresh();
      } else {
        submittedRef.current = false;
        setSubmitting(false);
        setSubmitError(t.ielts.submitFailed);
      }
    } catch {
      submittedRef.current = false;
      setSubmitting(false);
      setSubmitError(t.ielts.submitFailed);
    }
  }, [attemptId, skillByQuestionId, orderedSkills, lockSections, mode, router, t.ielts.submitFailed]);

  const handleExamExpire = useCallback(() => {
    void executeSubmit(true);
  }, [executeSubmit]);

  const handleSectionExpire = useCallback((skill: ExamSection["skill"]) => {
    setExpiredSkills((prev) => (prev[skill] ? prev : { ...prev, [skill]: true }));
  }, []);

  // Warn before accidental tab close
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!submittedRef.current && !exitingRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  async function handleSaveAndExit() {
    setExiting(true);
    exitingRef.current = true;
    const saved = await flushSave(true);
    if (!saved) {
      exitingRef.current = false;
      setExiting(false);
      setSubmitError(t.ielts.offlineBackupStatus);
      return;
    }
    router.push(testId ? `/ielts/${testId}` : "/ielts");
    router.refresh();
  }

  function updateResp(questionId: string, patch: Partial<ResponseState>) {
    dirtyVersionRef.current.set(questionId, nextDirtyVersionRef.current++);
    setResponses((prev) => {
      const base: ResponseState = prev[questionId] ?? {
        responseText: "",
        selectedOptions: [],
        fileAssetId: null,
        fileName: null,
        flagged: false,
      };
      return { ...prev, [questionId]: { ...base, ...patch } };
    });
    if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
    localSaveTimerRef.current = setTimeout(() => {
      try {
        const dirtyPayload: Record<string, ResponseState> = {};
        for (const k of dirtyVersionRef.current.keys()) {
          const item = latestRef.current.responses[k];
          if (item) dirtyPayload[k] = item;
        }
        if (Object.keys(dirtyPayload).length > 0) {
          window.localStorage.setItem(
            `vibelms-attempt-${attemptId}`,
            JSON.stringify({ dirty: dirtyPayload }),
          );
        }
      } catch {
        // Ignore quota error
      }
    }, 500);
    setSaveStatus("dirty");
  }

  const skillLabels = useMemo<Record<ExamSection["skill"], string>>(
    () => ({
      LISTENING: t.ielts.skillListening,
      READING: t.ielts.skillReading,
      WRITING: t.ielts.skillWriting,
      SPEAKING: t.ielts.skillSpeaking,
    }),
    [t.ielts.skillListening, t.ielts.skillReading, t.ielts.skillWriting, t.ielts.skillSpeaking],
  );

  const groupMetaMap = useMemo(() => {
    const map = new Map<string, { label: string; skill: ExamSection["skill"]; groupIdx: number }>();
    for (const s of sections) {
      s.groups.forEach((g, gi) => {
        const short =
          s.skill === "READING"
            ? `${t.ielts.passageUnit} ${gi + 1}`
            : s.skill === "WRITING"
              ? `${t.ielts.taskUnit} ${gi + 1}`
              : `${t.ielts.partUnit} ${gi + 1}`;
        map.set(g.id, { label: `${skillLabels[s.skill]} · ${short}`, skill: s.skill, groupIdx: gi });
      });
    }
    return map;
  }, [sections, skillLabels, t.ielts.passageUnit, t.ielts.taskUnit, t.ielts.partUnit]);

  function addMark(payload: {
    groupId: string;
    quote: string;
    startOffset: number;
    endOffset: number;
    highlighted: boolean;
    color: HighlightColor;
    note?: string;
    bookmarked: boolean;
  }) {
    setHighlights((prev) => {
      const existing = prev.find(
        (m) =>
          m.groupId === payload.groupId &&
          m.quote === payload.quote &&
          (m.startOffset === payload.startOffset || m.startOffset == null),
      );
      if (existing) {
        return prev.map((m) =>
          m.id === existing.id
            ? {
                ...m,
                highlighted: m.highlighted || payload.highlighted,
                color: payload.highlighted ? payload.color : m.color,
                note: payload.note ?? m.note,
                bookmarked: m.bookmarked || payload.bookmarked,
              }
            : m,
        );
      }
      const truncatedQuote = payload.quote.slice(0, 400);
      const clampedEndOffset =
        payload.quote.length > 400
          ? payload.startOffset + truncatedQuote.length
          : payload.endOffset;
      return [
        ...prev,
        {
          id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          groupId: payload.groupId,
          quote: truncatedQuote,
          startOffset: payload.startOffset,
          endOffset: clampedEndOffset,
          highlighted: payload.highlighted,
          color: payload.color,
          note: payload.note,
          bookmarked: payload.bookmarked,
          createdAt: new Date().toISOString(),
        },
      ];
    });
    highlightsVersionRef.current += 1;
    highlightsDirtyRef.current = true;
    setSaveStatus("dirty");
    setSelectionTooltip(null);
    window.getSelection()?.removeAllRanges();
  }

  function updateMark(id: string, patch: Partial<PassageMark>) {
    setHighlights((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
    highlightsVersionRef.current += 1;
    highlightsDirtyRef.current = true;
    setSaveStatus("dirty");
  }

  function deleteMark(id: string) {
    setHighlights((prev) => prev.filter((m) => m.id !== id));
    setActiveMarkPopover((prev) => {
      if (!prev) return null;
      const left = prev.markIds.filter((mid) => mid !== id);
      return left.length === 0 ? null : { ...prev, markIds: left };
    });
    highlightsVersionRef.current += 1;
    highlightsDirtyRef.current = true;
    setSaveStatus("dirty");
  }

  function jumpToMark(mark: PassageMark) {
    const gm = groupMetaMap.get(mark.groupId);
    if (!gm) return;
    if (
      isSectionLockedBack({
        orderedSkills,
        currentSkill: activeSkill,
        targetSkill: gm.skill,
        lockSections,
        mode,
      })
    ) {
      return;
    }
    if (gm.skill !== activeSkill) {
      if (lockSections && mode === "EXAM" && !isRevision) {
        pendingMarkJumpRef.current = { groupIdx: gm.groupIdx, markId: mark.id };
        setPendingSkillSwitch(gm.skill);
        return;
      }
      setActiveSkill(gm.skill);
      setSaveStatus("dirty");
    }
    setActiveGroupIdx(gm.groupIdx);
    setMobilePane("passage");
    setPulseMarkId(mark.id);
    setTimeout(() => {
      const el = document.querySelector(`[data-mark-id~="${mark.id}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    setTimeout(() => setPulseMarkId(null), 1800);
  }

  function capturePassageSelection() {
    if (!activeGroup || !activeGroup.passageText || !passageContainerRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!passageContainerRef.current.contains(range.commonAncestorContainer)) return;

    const rawQuote = sel.toString();
    const trimmedQuote = rawQuote.trim();
    if (trimmedQuote.length < 2) return;

    const preRange = document.createRange();
    preRange.selectNodeContents(passageContainerRef.current);
    preRange.setEnd(range.startContainer, range.startOffset);
    const leadingSpaces = rawQuote.length - rawQuote.trimStart().length;
    const startOffset = preRange.toString().length + leadingSpaces;
    const endOffset = startOffset + trimmedQuote.length;

    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    const coords = computePopoverCoords(rect, mode === "PRACTICE" ? 560 : 480);

    setActiveMarkPopover(null);
    setSelectionTooltip({
      groupId: activeGroup.id,
      quote: trimmedQuote,
      startOffset,
      endOffset,
      ...coords,
    });
  }

  function renderMarkedPassage(text: string, groupId: string) {
    const groupMarks = highlights.filter((h) => h.groupId === groupId);
    const segments = slicePassageMarks(text, groupMarks);
    return segments.map((seg) => {
      if (seg.marks.length === 0) {
        return <span key={`${seg.start}-${seg.end}`}>{seg.text}</span>;
      }
      const highlighted = seg.marks.filter((m) => m.highlighted);
      const topHl = highlighted[highlighted.length - 1];
      const hasBookmark = seg.marks.some((m) => m.bookmarked);
      const hasNote = seg.marks.some((m) => Boolean(m.note));
      const isPulsing = pulseMarkId != null && seg.marks.some((m) => m.id === pulseMarkId);

      const classes = [
        topHl ? `ielts-hl-${topHl.color}` : "",
        hasBookmark ? "ielts-bookmark-mark" : "",
        hasNote ? "ielts-note-mark" : "",
        isPulsing ? "ielts-mark-pulse" : "",
      ]
        .filter(Boolean)
        .join(" ");

      return (
        <mark
          key={`${seg.start}-${seg.end}`}
          data-mark-id={seg.marks.map((m) => m.id).join(" ")}
          className={classes}
          style={!topHl ? { backgroundColor: "transparent", color: "inherit" } : undefined}
          aria-label={
            seg.marks
              .map((m) =>
                [m.bookmarked ? t.ielts.markBookmark : "", m.note ? `${t.ielts.markNote}: ${m.note}` : ""]
                  .filter(Boolean)
                  .join(" · "),
              )
              .filter(Boolean)
              .join(" | ") || t.ielts.markHighlight
          }
          onClick={(e) => {
            e.stopPropagation();
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed) return;
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const coords = computePopoverCoords(rect, 290);
            setSelectionTooltip(null);
            setActiveMarkPopover({
              markIds: seg.marks.map((m) => m.id),
              ...coords,
            });
          }}
        >
          {seg.text}
          {hasBookmark && (
            <Bookmark
              className="ml-0.5 inline h-3 w-3 align-text-top text-vibe-brand"
              fill="currentColor"
            />
          )}
        </mark>
      );
    });
  }

  const isAnswered = (qId: string) => {
    const r = responses[qId];
    return Boolean(r?.responseText?.trim() || r?.selectedOptions?.length || r?.fileAssetId);
  };

  const reviewStats = useMemo(() => {
    return sections.map((sec) => {
      const qs = sec.groups.flatMap((g) => g.questions);
      const answered = qs.filter((q) => isAnswered(q.id)).length;
      const flagged = qs.filter((q) => responses[q.id]?.flagged).length;
      return { skill: sec.skill, total: qs.length, answered, unanswered: qs.length - answered, flagged };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, responses]);

  const fontSizeClass =
    fontScale === "xl" ? "text-[18px]" : fontScale === "lg" ? "text-[16.5px]" : "text-[15px]";

  const sectionQuestions = useMemo(
    () => currentSection.groups.flatMap((g, gi) => g.questions.map((q) => ({ q, gi }))),
    [currentSection],
  );

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (!e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "n" || k === "p") {
      e.preventDefault();
      if (sectionQuestions.length === 0) return;
      const nextIdx =
        k === "n"
          ? Math.min(sectionQuestions.length - 1, focusedQIdx + 1)
          : Math.max(0, focusedQIdx - 1);
      setFocusedQIdx(nextIdx);
      const target = sectionQuestions[nextIdx];
      if (target) {
        setActiveGroupIdx(target.gi);
        setMobilePane("questions");
        setTimeout(() => {
          document.getElementById(`q-${target.q.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 50);
      }
    } else if (k === "f") {
      e.preventDefault();
      const target = sectionQuestions[focusedQIdx];
      if (target && target.q.type !== "FREE_WRITING" && target.q.type !== "SPEAKING_AUDIO") {
        const curFlagged = Boolean(latestRef.current.responses[target.q.id]?.flagged);
        updateResp(target.q.id, { flagged: !curFlagged });
      }
    } else if (k === "h") {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !activeGroup?.passageText || !passageContainerRef.current) return;
      const range = sel.getRangeAt(0);
      if (!passageContainerRef.current.contains(range.commonAncestorContainer)) return;
      e.preventDefault();
      const rawQuote = sel.toString();
      const trimmedQuote = rawQuote.trim();
      if (trimmedQuote.length < 2) return;
      const preRange = document.createRange();
      preRange.selectNodeContents(passageContainerRef.current);
      preRange.setEnd(range.startContainer, range.startOffset);
      const leadingSpaces = rawQuote.length - rawQuote.trimStart().length;
      const startOffset = preRange.toString().length + leadingSpaces;
      addMark({
        groupId: activeGroup.id,
        quote: trimmedQuote,
        startOffset,
        endOffset: startOffset + trimmedQuote.length,
        highlighted: true,
        color: hlColor,
        bookmarked: false,
      });
    }
  };

  // Alt+N / Alt+P / Alt+F / Alt+H exam keyboard shortcuts (bound once via ref)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isSplitSkill = currentSection.skill === "READING" || currentSection.skill === "WRITING";
  const hasListeningContext =
    currentSection.skill === "LISTENING" &&
    Boolean(activeGroup?.mediaFile || activeGroup?.passageText);
  const isSplitLayout = isSplitSkill || hasListeningContext;
  const currentSkillIndex = orderedSkills.indexOf(activeSkill);
  const nextSkillInOrder =
    currentSkillIndex >= 0 && currentSkillIndex < orderedSkills.length - 1
      ? orderedSkills[currentSkillIndex + 1]
      : null;
  const groupHighlights = activeGroup ? highlights.filter((h) => h.groupId === activeGroup.id && (h.highlighted || h.note)) : [];
  const groupBookmarks = activeGroup ? highlights.filter((h) => h.groupId === activeGroup.id && h.bookmarked) : [];
  const totalBookmarks = highlights.filter((h) => h.bookmarked).length;

  function requestSkillChange(targetSkill: ExamSection["skill"]) {
    if (targetSkill === activeSkill) return;
    if (
      isSectionLockedBack({
        orderedSkills,
        currentSkill: activeSkill,
        targetSkill,
        lockSections,
        mode,
      })
    ) {
      return;
    }
    if (lockSections && mode === "EXAM" && !isRevision) {
      setPendingSkillSwitch(targetSkill);
      return;
    }
    setActiveSkill(targetSkill);
    setActiveGroupIdx(0);
    setMobilePane("passage");
    setSaveStatus("dirty");
  }

  const canGoPrevPart = activeGroupIdx > 0;
  const canGoNextPart =
    activeGroupIdx < currentSection.groups.length - 1 || Boolean(nextSkillInOrder);

  function goPrevPart() {
    if (activeGroupIdx > 0) {
      setActiveGroupIdx(activeGroupIdx - 1);
      setMobilePane("passage");
    }
  }

  function goNextPart() {
    if (activeGroupIdx < currentSection.groups.length - 1) {
      setActiveGroupIdx(activeGroupIdx + 1);
      setMobilePane("passage");
    } else if (nextSkillInOrder) {
      requestSkillChange(nextSkillInOrder);
    }
  }

  function startSplitDrag(e: React.MouseEvent) {
    e.preventDefault();
    splitDragCleanupRef.current?.();
    const onMove = (ev: MouseEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const raw = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.max(32, Math.min(68, raw)));
    };
    const cleanup = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", cleanup);
      if (splitDragCleanupRef.current === cleanup) {
        splitDragCleanupRef.current = null;
      }
    };
    splitDragCleanupRef.current = cleanup;
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", cleanup);
  }

  return (
    <div
      className="flex min-h-screen flex-col bg-vibe-canvas text-vibe-ink"
      onMouseDown={() => {
        if (selectionTooltip) setSelectionTooltip(null);
        if (activeMarkPopover) setActiveMarkPopover(null);
      }}
    >
      {/* Sticky Top Exam Header */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border bg-vibe-surface px-3 py-2.5 shadow-xs sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <h1 className="truncate text-sm font-extrabold tracking-tight text-vibe-ink sm:text-base">
            {testTitle}
          </h1>
          <Badge size="small" variation={mode === "EXAM" ? "warning" : "info"} className="shrink-0 whitespace-nowrap">
            {mode === "EXAM" ? t.ielts.examBadge : t.ielts.practiceBadge} · {module === "ACADEMIC" ? "AC" : "GT"}
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:flex-wrap sm:gap-2">
          {mode === "EXAM" && (
            <ExamCountdownClock
              activeSkill={activeSkill}
              sectionBudgets={sectionBudgets}
              expiresAt={expiresAt}
              initialNowMs={initialNowMs}
              sectionDeadlines={sectionDeadlines}
              onExpire={handleExamExpire}
              onSectionExpire={handleSectionExpire}
            />
          )}

          {enableExamNotes && (
          <button
            type="button"
            onClick={() => {
              setDrawerTab(
                totalBookmarks > 0
                  ? "bookmarks"
                  : highlights.length > 0
                    ? "highlights"
                    : "scratchpad",
              );
              setNotesOpen((v) => !v);
            }}
            className={`hidden sm:inline-flex ${
              notesOpen ? "vibe-btn-primary vibe-btn-sm" : "vibe-btn-secondary vibe-btn-sm"
            }`}
            title={t.ielts.bookmarksNotesTooltip}
          >
            <StickyNote className="h-3.5 w-3.5" />
            <span>{t.ielts.notes}</span>
            {totalBookmarks > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono font-tabular text-[10px] leading-none ${
                  notesOpen ? "bg-white/20 text-white" : "vibe-brand-bg"
                }`}
              >
                {totalBookmarks}
              </span>
            )}
          </button>
          )}

          <div
            className="vibe-segmented hidden sm:inline-flex"
            role="group"
            aria-label={t.ielts.textSizeLabel}
          >
            {(["normal", "lg", "xl"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={fontScale === s}
                onClick={() => setFontScale(s)}
                className={`vibe-segmented-btn ${
                  fontScale === s ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {s === "normal" ? "A" : s === "lg" ? "A+" : "A++"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShortcutsOpen((v) => !v)}
            className="vibe-icon-btn vibe-icon-btn-sm hidden sm:inline-flex"
            aria-label={t.ielts.keyboardShortcuts}
            title={t.ielts.keyboardShortcuts}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleColorMode}
            className="vibe-icon-btn vibe-icon-btn-sm hidden sm:inline-flex"
            aria-label={colorMode === "light" ? t.nav.switchToDark : t.nav.switchToLight}
            title={colorMode === "light" ? t.nav.switchToDark : t.nav.switchToLight}
          >
            {colorMode === "light" ? (
              <Moon className="h-3.5 w-3.5" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-amber-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => flushSave(true)}
            className="vibe-btn-ghost vibe-btn-sm hidden sm:inline-flex"
            title={t.ielts.saveProgressTooltip}
          >
            {saveStatus === "saving" ? (
              t.ielts.savingStatus
            ) : saveStatus === "dirty" ? (
              <>
                <Save className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" /> {t.ielts.saveStatusBtn}
              </>
            ) : saveStatus === "error" ? (
              <span className="text-amber-600 dark:text-amber-400">{t.ielts.offlineBackupStatus}</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" /> {t.ielts.savedStatus}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={exiting || submitting}
            onClick={() => void handleSaveAndExit()}
            className="vibe-btn-secondary vibe-btn-sm hidden sm:inline-flex"
            title={t.ielts.saveAndExitTooltip}
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{t.ielts.saveAndExitBtn}</span>
          </button>

          {/* Compact Mobile Overflow Menu (< 640px) */}
          <div className="relative sm:hidden" ref={mobileMenuRef}>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={t.ielts.moreActionsLabel}
              title={t.ielts.moreActionsLabel}
              aria-expanded={mobileMenuOpen}
              className="vibe-icon-btn vibe-icon-btn-sm"
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>
            {mobileMenuOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-56 space-y-1 rounded-xl border border-vibe-border bg-vibe-surface p-2 shadow-xl">
                {enableExamNotes && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setDrawerTab(
                        totalBookmarks > 0
                          ? "bookmarks"
                          : highlights.length > 0
                            ? "highlights"
                            : "scratchpad",
                      );
                      setNotesOpen((v) => !v);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-vibe-ink hover:bg-vibe-muted"
                  >
                    <span className="inline-flex items-center gap-2">
                      <StickyNote className="h-3.5 w-3.5 text-vibe-sub" />
                      {t.ielts.notes}
                    </span>
                    {totalBookmarks > 0 && (
                      <span className="vibe-brand-bg rounded-full px-1.5 py-0.5 font-mono font-tabular text-[10px] leading-none">
                        {totalBookmarks}
                      </span>
                    )}
                  </button>
                )}

                <div className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5">
                  <span className="text-xs font-semibold text-vibe-sub">{t.ielts.textSizeLabel}</span>
                  <div
                    className="vibe-segmented"
                    role="group"
                    aria-label={t.ielts.textSizeLabel}
                  >
                    {(["normal", "lg", "xl"] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={fontScale === s}
                        onClick={() => setFontScale(s)}
                        className={`vibe-segmented-btn ${
                          fontScale === s ? "vibe-segmented-btn-active" : ""
                        }`}
                      >
                        {s === "normal" ? "A" : s === "lg" ? "A+" : "A++"}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    toggleColorMode();
                    setMobileMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-vibe-ink hover:bg-vibe-muted"
                >
                  {colorMode === "light" ? (
                    <Moon className="h-3.5 w-3.5 text-vibe-sub" />
                  ) : (
                    <Sun className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  {colorMode === "light" ? t.nav.switchToDark : t.nav.switchToLight}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void flushSave(true);
                    setMobileMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-vibe-ink hover:bg-vibe-muted"
                >
                  {saveStatus === "saved" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Save className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  )}
                  {saveStatus === "saving"
                    ? t.ielts.savingStatus
                    : saveStatus === "saved"
                      ? t.ielts.savedStatus
                      : t.ielts.saveStatusBtn}
                </button>

                <div className="border-t border-vibe-border pt-1">
                  <button
                    type="button"
                    disabled={exiting || submitting}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSaveAndExit();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-vibe-ink hover:bg-vibe-muted disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5 text-vibe-sub" />
                    {t.ielts.saveAndExitBtn}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => setReviewModalOpen(true)}
            className="vibe-btn-primary vibe-btn-sm"
          >
            <Send className="h-3.5 w-3.5" /> {t.ielts.submit}
          </button>
        </div>
      </header>

      {/* Skill Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border bg-vibe-surface px-4 py-2 sm:px-6">
        <div
          className="flex flex-wrap gap-1.5"
          role="tablist"
          aria-label={testTitle}
          onKeyDown={(e) => {
            const unlockedSkills = sections
              .map((s) => s.skill)
              .filter(
                (sk) =>
                  !isSectionLockedBack({
                    orderedSkills,
                    currentSkill: activeSkill,
                    targetSkill: sk,
                    lockSections,
                    mode,
                  }),
              );
            handleTabListKeyDown(e, unlockedSkills, activeSkill, (nextSkill) => {
              if (nextSkill === activeSkill) return;
              if (lockSections && mode === "EXAM" && !isRevision) {
                setPendingSkillSwitch(nextSkill);
                return;
              }
              setActiveSkill(nextSkill);
              setActiveGroupIdx(0);
              setMobilePane("passage");
              setSaveStatus("dirty");
            });
          }}
        >
          {sections.map((sec) => {
            const Icon = SKILL_META[sec.skill].icon;
            const active = sec.skill === activeSkill;
            const isLockedBack = isSectionLockedBack({
              orderedSkills,
              currentSkill: activeSkill,
              targetSkill: sec.skill,
              lockSections,
              mode,
            });
            const st = reviewStats.find((s) => s.skill === sec.skill);
            return (
              <button
                key={sec.skill}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                disabled={isLockedBack}
                onClick={() => {
                  if (isLockedBack) return;
                  if (sec.skill !== activeSkill) {
                    if (lockSections && mode === "EXAM" && !isRevision) {
                      setPendingSkillSwitch(sec.skill);
                      return;
                    }
                    setActiveSkill(sec.skill);
                    setActiveGroupIdx(0);
                    setMobilePane("passage");
                    setSaveStatus("dirty");
                  }
                }}
                aria-label={isLockedBack ? `${skillLabels[sec.skill]} ${t.ielts.lockedSectionSuffix}` : skillLabels[sec.skill]}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
                  active
                    ? "vibe-brand-bg"
                    : isLockedBack
                      ? "cursor-not-allowed text-vibe-dim opacity-55"
                      : "text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
                }`}
              >
                {isLockedBack ? <Lock className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
                {skillLabels[sec.skill]}
                {st && (
                  <span className={`font-mono text-[10px] ${active ? "opacity-85" : "text-vibe-dim"}`}>
                    {st.answered}/{st.total}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {currentSection.groups.map((g, gi) => {
            const isPerSecListening =
              currentSection.skill === "LISTENING" &&
              currentSection.audioMode === "PER_SECTION" &&
              Boolean(g.audioFile);
            const isPartPlaying = isPerSecListening && playingGroupId === g.id;
            const isPartPlayed = isPerSecListening && playedGroupIds.includes(g.id);
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveGroupIdx(gi)}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold sm:min-h-0 ${
                  gi === activeGroupIdx
                    ? "bg-vibe-teal/15 text-vibe-secondary"
                    : "text-vibe-sub hover:bg-vibe-muted"
                }`}
              >
                <span>
                  {currentSection.skill === "READING"
                    ? `${t.ielts.passageUnit} ${gi + 1}`
                    : currentSection.skill === "WRITING"
                      ? `${t.ielts.taskUnit} ${gi + 1}`
                      : `${t.ielts.partUnit} ${gi + 1}`}
                </span>
                {isPerSecListening &&
                  (mode === "EXAM" ? (
                    isPartPlaying ? (
                      <Volume2 className="h-3 w-3 animate-pulse text-vibe-brand" />
                    ) : isPartPlayed ? (
                      <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Headphones className="h-3 w-3 opacity-70" />
                    )
                  ) : (
                    <Headphones className="h-3 w-3 opacity-70" />
                  ))}
              </button>
            );
          })}
        </div>
      </div>

      {/* Keep EXAM Listening <audio> mounted at root so switching tabs never cuts off playback */}
      {mode === "EXAM" &&
        (listeningSection?.audioMode ?? "SINGLE") === "SINGLE" &&
        listeningSection?.audioFile && (
          <audio
            ref={audioRef}
            className="hidden"
            src={`/api/files/${listeningSection.audioFile.id}`}
            onEnded={() => setAudioPlaying(false)}
            onError={() => {
              setAudioPlaying(false);
              setAudioLoading(false);
              setSubmitError(t.ielts.audioLoadError);
            }}
          />
        )}

      {mode === "EXAM" && listeningSection?.audioMode === "PER_SECTION" && (
        <audio
          ref={groupAudioRef}
          className="hidden"
          onEnded={() => {
            setPlayingGroupId(null);
            setPlayingGroupTitle(null);
          }}
          onError={() => {
            setPlayingGroupId(null);
            setPlayingGroupTitle(null);
            setGroupAudioLoadingId(null);
            setSubmitError(t.ielts.audioLoadError);
          }}
        />
      )}

      {/* Mini Listening status bar when student views another tab/part while EXAM audio is playing */}
      {mode === "EXAM" &&
        ((audioPlaying && currentSection.skill !== "LISTENING") ||
          (playingGroupId !== null &&
            (currentSection.skill !== "LISTENING" || activeGroup?.id !== playingGroupId))) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))] px-4 py-1.5 text-xs sm:px-6">
            <div className="flex items-center gap-2 font-semibold text-vibe-brand">
              <Headphones className="h-3.5 w-3.5 shrink-0" />
              <span>
                {playingGroupId && playingGroupTitle
                  ? `${playingGroupTitle} · ${t.ielts.playingAudio}`
                  : t.ielts.playingAudio}
              </span>
              <ExamListeningProgressBar
                audioRef={playingGroupId ? groupAudioRef : audioRef}
                variant="timeOnly"
                active
              />
            </div>
            <div className="flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-vibe-sub" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioVolume}
                aria-label={t.ielts.audioVolumeLabel}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setAudioVolume(v);
                  if (audioRef.current) audioRef.current.volume = v;
                  if (groupAudioRef.current) groupAudioRef.current.volume = v;
                }}
                className="w-20 accent-[var(--vibe-primary,#1D4E89)]"
              />
            </div>
          </div>
        )}

      {/* Listening Audio Bar — Practice Mode (Whole Test or Per-Section) with Word-Level Synced Transcript */}
      {currentSection.skill === "LISTENING" &&
        mode === "PRACTICE" &&
        (() => {
          const isPerSection = currentSection.audioMode === "PER_SECTION";
          const activePracticeAudio = isPerSection
            ? (activeGroup?.audioFile ?? null)
            : (currentSection.audioFile ?? null);
          const hasAnyTranscript = Boolean(
            activePracticeAudio?.hasSyncedTranscript || currentSection.transcript,
          );
          if (!activePracticeAudio && !hasAnyTranscript) return null;
          const playerTitle = isPerSection
            ? (activeGroup?.title ?? t.ielts.skillListening)
            : (activeGroup?.title || t.ielts.skillListening);
          return (
            <PracticeListeningPlayer
              title={playerTitle}
              audioFile={activePracticeAudio}
              fallbackTranscript={currentSection.transcript}
              vocabEnabled={enableVocabSection}
            />
          );
        })()}

      {/* Listening Audio Bar — Exam Mode (Whole Test) */}
      {currentSection.skill === "LISTENING" &&
        mode === "EXAM" &&
        (currentSection.audioMode ?? "SINGLE") === "SINGLE" &&
        currentSection.audioFile && (
          <div className="border-b border-vibe-border bg-[var(--vibe-primary-soft,rgba(29,78,137,0.06))] px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-vibe-brand">
                <Headphones className="h-4 w-4 shrink-0" />
                <span className="min-w-0 break-words">
                  {currentSection.audioFile.originalName}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  <Lock className="h-3 w-3" /> {t.ielts.playsOnce}
                </span>
              </div>
              <div className="flex w-full max-w-lg flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={audioPlayed || audioLoading}
                    onClick={() => {
                      if (!audioRef.current || audioPlayed || audioLoading) return;
                      setAudioLoading(true);
                      audioRef.current.volume = audioVolume;
                      audioRef.current
                        .play()
                        .then(() => {
                          setAudioPlayed(true);
                          setAudioPlaying(true);
                          latestRef.current.audioPlayed = true;
                          void fetch(`/api/ielts/attempts/${attemptId}/save`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            keepalive: true,
                            body: JSON.stringify({ listeningAudioPlayed: true }),
                          })
                            .then((res) => {
                              if (!res.ok) setSaveStatus("dirty");
                            })
                            .catch(() => {
                              setSaveStatus("dirty");
                            });
                        })
                        .catch(() => {
                          setAudioPlaying(false);
                        })
                        .finally(() => {
                          setAudioLoading(false);
                        });
                    }}
                    className="vibe-btn-primary vibe-btn-sm"
                  >
                    {audioLoading
                      ? t.common.loading
                      : audioPlaying
                        ? t.ielts.playingAudio
                        : audioPlayed
                          ? t.ielts.playedAudio
                          : t.ielts.playExamAudio}
                  </button>
                  <ExamListeningProgressBar
                    audioRef={audioRef}
                    active
                    ariaLabel={t.ielts.seekAudioLabel}
                  />
                  <div className="flex items-center gap-1.5">
                    <Volume2 className="h-3.5 w-3.5 text-vibe-sub" />
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={audioVolume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setAudioVolume(v);
                        if (audioRef.current) audioRef.current.volume = v;
                      }}
                      className="h-9 w-20 sm:h-auto sm:w-16"
                    aria-label={t.ielts.audioVolumeLabel}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Listening Audio Bar — Exam Mode (Per-Section) */}
      {currentSection.skill === "LISTENING" &&
        mode === "EXAM" &&
        currentSection.audioMode === "PER_SECTION" &&
        activeGroup?.audioFile && (
          <div className="border-b border-vibe-border bg-[var(--vibe-primary-soft,rgba(29,78,137,0.06))] px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-vibe-brand">
                <Headphones className="h-4 w-4 shrink-0" />
                <span className="min-w-0 break-words">
                  {activeGroup.title} · {activeGroup.audioFile.originalName}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  <Lock className="h-3 w-3" /> {t.ielts.playsOnce}
                </span>
              </div>
              {(() => {
                  const isThisPlaying = playingGroupId === activeGroup.id;
                  const isThisPlayed = playedGroupIds.includes(activeGroup.id);
                  const isOtherPlaying = playingGroupId !== null && !isThisPlaying;
                  const isLoadingThis = groupAudioLoadingId === activeGroup.id;
                  return (
                    <div className="flex w-full max-w-lg flex-wrap items-center gap-3">
                      <span title={isOtherPlaying ? t.ielts.otherPartPlayingHint : undefined}>
                      <button
                        type="button"
                        disabled={isThisPlayed || isOtherPlaying || groupAudioLoadingId !== null}
                        onClick={() => {
                          if (!groupAudioRef.current || !activeGroup.audioFile || groupAudioLoadingId !== null) return;
                          const targetGroupId = activeGroup.id;
                          const targetGroupTitle = activeGroup.title;
                          setGroupAudioLoadingId(targetGroupId);
                          groupAudioRef.current.src = `/api/files/${activeGroup.audioFile.id}`;
                          groupAudioRef.current.volume = audioVolume;
                          groupAudioRef.current
                            .play()
                            .then(() => {
                              const nextPlayed = Array.from(
                                new Set([...latestRef.current.playedGroupIds, targetGroupId]),
                              );
                              setPlayedGroupIds(nextPlayed);
                              setPlayingGroupId(targetGroupId);
                              setPlayingGroupTitle(targetGroupTitle);
                              latestRef.current.playedGroupIds = nextPlayed;
                              void fetch(`/api/ielts/attempts/${attemptId}/save`, {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                keepalive: true,
                                body: JSON.stringify({ listeningPlayedGroupIds: nextPlayed }),
                              })
                                .then((res) => {
                                  if (!res.ok) setSaveStatus("dirty");
                                })
                                .catch(() => {
                                  setSaveStatus("dirty");
                                });
                            })
                            .catch(() => {
                              setPlayingGroupId(null);
                              setPlayingGroupTitle(null);
                            })
                            .finally(() => {
                              setGroupAudioLoadingId(null);
                            });
                        }}
                        className="vibe-btn-primary vibe-btn-sm"
                      >
                        {isLoadingThis
                          ? t.common.loading
                          : isThisPlaying
                            ? t.ielts.playingAudio
                            : isThisPlayed
                              ? t.ielts.playedAudio
                              : t.ielts.playSectionAudio}
                      </button>
                      </span>
                      <ExamListeningProgressBar
                        audioRef={groupAudioRef}
                        active={isThisPlaying}
                        completed={isThisPlayed}
                        completedLabel={t.ielts.playedAudio}
                        idleLabel="00:00"
                        ariaLabel={t.ielts.seekAudioLabel}
                      />
                      <div className="flex items-center gap-1.5">
                        <Volume2 className="h-3.5 w-3.5 text-vibe-sub" />
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={audioVolume}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setAudioVolume(v);
                            if (groupAudioRef.current) groupAudioRef.current.volume = v;
                          }}
                          className="h-9 w-20 sm:h-auto sm:w-16"
                          aria-label={t.ielts.audioVolumeLabel}
                        />
                      </div>
                    </div>
                  );
                })()}
            </div>
          </div>
        )}

      {/* Section Time-Up Cue in Multi-Skill Exam Mode */}
      {mode === "EXAM" &&
        sections.length > 1 &&
        Boolean(expiredSkills[activeSkill]) &&
        !dismissedTimeoutSkills[activeSkill] && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 sm:px-6">
            <div className="flex items-center gap-2 font-semibold">
              <Clock className="h-4 w-4 shrink-0" />
              <span>
                {t.ielts.sectionTimeUpMsg.replace("{skill}", skillLabels[activeSkill])}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {nextSkillInOrder && (
                <button
                  type="button"
                  onClick={() => requestSkillChange(nextSkillInOrder)}
                  className="vibe-btn-primary vibe-btn-sm"
                >
                  {t.ielts.moveToSkillBtn.replace("{skill}", skillLabels[nextSkillInOrder])}
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                aria-label={t.common.close}
                title={t.common.close}
                onClick={() =>
                  setDismissedTimeoutSkills((prev) => ({ ...prev, [activeSkill]: true }))
                }
                className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

      {/* Mobile Pane Toggle for Reading / Writing / Listening Diagram */}
      {isSplitLayout && (
        <div className="flex border-b border-vibe-border bg-vibe-surface px-4 py-2 lg:hidden">
          <div
            className="vibe-segmented grid w-full grid-cols-2"
            role="tablist"
            aria-label={t.ielts.questionsTab}
            onKeyDown={(e) =>
              handleTabListKeyDown(e, ["passage", "questions"] as const, mobilePane, setMobilePane)
            }
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === "passage"}
              tabIndex={mobilePane === "passage" ? 0 : -1}
              onClick={() => setMobilePane("passage")}
              className={`vibe-segmented-btn ${
                mobilePane === "passage" ? "vibe-segmented-btn-active" : ""
              }`}
            >
              {currentSection.skill === "READING"
                ? t.ielts.passageTab
                : currentSection.skill === "WRITING"
                  ? t.ielts.promptChartTab
                  : activeGroup?.passageText && !activeGroup?.mediaFile
                    ? t.ielts.listeningNotesTab
                    : t.ielts.diagramMapTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === "questions"}
              tabIndex={mobilePane === "questions" ? 0 : -1}
              onClick={() => setMobilePane("questions")}
              className={`vibe-segmented-btn ${
                mobilePane === "questions" ? "vibe-segmented-btn-active" : ""
              }`}
            >
              {currentSection.skill === "WRITING" ? t.ielts.yourEssayTab : t.ielts.questionsTab}
            </button>
          </div>
        </div>
      )}

      {submitError && !reviewModalOpen && pendingSkillSwitch === null && (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-center text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {submitError}
        </div>
      )}

      {/* Main Split-Pane Workspace */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-4 pb-28 sm:px-6 sm:py-5 sm:pb-24">
        {activeGroup && (
          <div
            ref={splitContainerRef}
            className={
              isSplitLayout ? "flex flex-col gap-4 lg:flex-row lg:gap-0" : "mx-auto max-w-4xl space-y-5"
            }
          >
            {/* Left Pane (Passage / Chart / Prompt / Listening Diagram) */}
            {(isSplitLayout || activeGroup.passageText) && (
              <div
                style={isSplitLayout ? { flexBasis: `${splitPct}%` } : undefined}
                className={`vibe-card flex min-w-0 flex-col overflow-hidden lg:max-h-[calc(100vh-14rem)] ${
                  isSplitLayout && mobilePane !== "passage" ? "hidden lg:flex" : "flex"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border bg-vibe-canvas px-4 py-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-vibe-sub">
                    {activeGroup.title}
                  </span>
                  {activeGroup.passageText && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="hidden text-[11px] font-medium text-vibe-dim xl:inline">
                        {t.ielts.selectToMarkHint}
                      </span>
                      {groupBookmarks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerTab("bookmarks");
                            setNotesOpen(true);
                          }}
                          className="vibe-btn-secondary vibe-btn-sm"
                        >
                          <Bookmark className="h-3.5 w-3.5 text-vibe-brand" /> {groupBookmarks.length}
                        </button>
                      )}
                      {groupHighlights.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerTab("highlights");
                            setNotesOpen(true);
                          }}
                          className="vibe-btn-secondary vibe-btn-sm"
                        >
                          <Highlighter className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" /> {groupHighlights.length}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div
                  className={`overflow-y-auto p-5 ${fontSizeClass}`}
                  onScroll={() => {
                    if (selectionTooltip) setSelectionTooltip(null);
                    if (activeMarkPopover) setActiveMarkPopover(null);
                  }}
                >
                  {activeGroup.instructions && (
                    <p className="mb-3 whitespace-pre-line rounded-lg bg-vibe-muted p-3 text-xs font-semibold text-vibe-sub">
                      {activeGroup.instructions}
                    </p>
                  )}
                  {activeGroup.mediaFile && (
                    <VibeZoomableImage
                      src={`/api/files/${activeGroup.mediaFile.id}`}
                      alt={activeGroup.mediaFile.originalName}
                      className="w-full rounded-lg border border-vibe-border bg-white p-2"
                      containerClassName="mb-4 w-full"
                    />
                  )}
                  {activeGroup.passageText && (
                    <div
                      ref={passageContainerRef}
                      onMouseUp={capturePassageSelection}
                      onTouchEnd={capturePassageSelection}
                      className="prose-reading select-text whitespace-pre-wrap text-vibe-ink"
                    >
                      {renderMarkedPassage(activeGroup.passageText, activeGroup.id)}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Draggable Resize Handle on Desktop */}
            {isSplitLayout && (
              <div
                onMouseDown={startSplitDrag}
                onDoubleClick={() => setSplitPct(50)}
                className="vibe-resize-handle hidden lg:flex"
                title={t.ielts.resizePanesTooltip}
              />
            )}

            {/* Right Pane (Questions / Editor / Speaking) */}
            <div
              style={isSplitLayout ? { flexBasis: `${100 - splitPct}%` } : undefined}
              className={`min-w-0 space-y-4 overflow-y-auto lg:max-h-[calc(100vh-14rem)] lg:pr-1 ${
                isSplitLayout && mobilePane !== "questions" ? "hidden lg:block" : "block"
              }`}
            >
              {currentSection.skill === "LISTENING" && !hasListeningContext && (
                <div className="vibe-card p-4">
                  <div className="font-bold">{activeGroup.title}</div>
                  <div className="mt-1 whitespace-pre-line text-xs text-vibe-sub">
                    {activeGroup.instructions}
                  </div>
                </div>
              )}

              {activeGroup.questions.map((q) => {
                const r = responses[q.id] ?? {
                  responseText: "",
                  selectedOptions: [],
                  fileAssetId: null,
                  fileName: null,
                  flagged: false,
                };
                const isChoice = [
                  "SINGLE_CHOICE",
                  "TRUE_FALSE_NOT_GIVEN",
                  "YES_NO_NOT_GIVEN",
                  "MATCHING_HEADINGS",
                  "MATCHING_INFO",
                ].includes(q.type);

                if (q.type === "FREE_WRITING") {
                  const wc = countWords(r.responseText);
                  const minW = activeGroup.promptMeta?.minWords ?? 150;
                  const recMin = activeGroup.promptMeta?.recommendedMinutes ?? (minW >= 250 ? 40 : 20);
                  const paragraphs = r.responseText
                    .split(/\n\s*\n/)
                    .map((p) => p.trim())
                    .filter(Boolean).length;
                  const pct = Math.min(100, Math.round((wc / minW) * 100));

                  return (
                    <div key={q.id} id={`q-${q.id}`} className="vibe-card flex flex-col p-5">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-bold">{q.prompt}</span>
                          <div className="text-[11px] text-vibe-dim">
                            {t.ielts.recommendedTimePrefix}: ~{recMin}{" "}
                            {pickCountUnit(recMin, t.ielts.minUnitSingular, t.ielts.minsUnit, locale)} · {paragraphs}{" "}
                            {pickCountUnit(paragraphs, t.ielts.paragraphUnitSingular, t.ielts.paragraphsUnit, locale)} ·{" "}
                            {r.responseText.length}{" "}
                            {pickCountUnit(r.responseText.length, t.ielts.charUnitSingular, t.ielts.charsUnit, locale)}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1.5 text-xs text-vibe-sub">
                            <input
                              type="checkbox"
                              checked={spellCheck}
                              onChange={(e) => setSpellCheck(e.target.checked)}
                            />
                            {t.ielts.spellcheckLabel}
                          </label>
                          <span
                            className={`font-tabular text-xs font-bold ${
                              wc >= minW
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            <span className="font-mono">
                              {wc} / {minW}
                            </span>{" "}
                            {t.exercises.wordsUnit}
                          </span>
                        </div>
                      </div>
                      <progress
                        className="vibe-progress mb-3 w-full"
                        value={pct}
                        max={100}
                        aria-label={`${wc} / ${minW} ${t.exercises.wordsUnit}`}
                        style={
                          {
                            "--progress-bar-fill": wc >= minW ? "#059669" : "#f59e0b",
                          } as React.CSSProperties
                        }
                      />
                      <textarea
                        rows={16}
                        spellCheck={spellCheck}
                        aria-label={t.ielts.essayDraftPh}
                        className={`vibe-textarea flex-1 p-4 leading-relaxed ${fontSizeClass}`}
                        placeholder={t.ielts.essayDraftPh}
                        value={r.responseText}
                        onChange={(e) => updateResp(q.id, { responseText: e.target.value })}
                      />
                      <div className="mt-3 rounded-lg border border-vibe-border bg-vibe-canvas px-3.5 py-2.5">
                        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                          {t.ielts.writingChecklist}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-vibe-sub">
                          {[
                            { key: `${q.id}-parts`, label: t.ielts.checkAnsweredParts },
                            { key: `${q.id}-para`, label: t.ielts.checkParagraphs },
                            { key: `${q.id}-spell`, label: t.ielts.checkSpelling },
                          ].map((chk) => (
                            <label key={chk.key} className="inline-flex cursor-pointer items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={Boolean(writingChecks[chk.key])}
                                onChange={(e) =>
                                  setWritingChecks((prev) => ({
                                    ...prev,
                                    [chk.key]: e.target.checked,
                                  }))
                                }
                              />
                              <span>{chk.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (q.type === "SPEAKING_AUDIO") {
                  const secQIdx = sectionQuestions.findIndex((item) => item.q.id === q.id);
                  return (
                    <div
                      key={q.id}
                      id={`q-${q.id}`}
                      onClick={() => secQIdx >= 0 && setFocusedQIdx(secQIdx)}
                      onFocusCapture={() => secQIdx >= 0 && setFocusedQIdx(secQIdx)}
                      className="vibe-card p-5"
                    >
                      <div className="font-tabular text-xs font-bold text-vibe-secondary">
                        {t.ielts.questionUnit} {q.questionNumber}
                      </div>
                      <p className="mt-1.5 text-sm font-bold text-vibe-ink">{q.prompt}</p>
                      <SpeakingRecorder
                        questionId={q.id}
                        prepSec={activeGroup.promptMeta?.prepSec ?? 0}
                        talkSec={activeGroup.promptMeta?.talkSec ?? 60}
                        existingFileId={r.fileAssetId}
                        existingFileName={r.fileName}
                        onRecordingStateChange={(active) =>
                          setActiveSpeakingIds((prev) =>
                            prev[q.id] === active ? prev : { ...prev, [q.id]: active },
                          )
                        }
                        onUploaded={(fileAssetId, fileName) =>
                          updateResp(q.id, {
                            fileAssetId,
                            fileName,
                            responseText: `Recorded audio (${fileName})`,
                          })
                        }
                      />
                    </div>
                  );
                }

                const secQIdx = sectionQuestions.findIndex((item) => item.q.id === q.id);
                return (
                  <div
                    key={q.id}
                    id={`q-${q.id}`}
                    onClick={() => secQIdx >= 0 && setFocusedQIdx(secQIdx)}
                    onFocusCapture={() => secQIdx >= 0 && setFocusedQIdx(secQIdx)}
                    className="vibe-card p-4"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="vibe-nav-active inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 font-mono font-tabular text-xs font-extrabold">
                        {q.questionNumber}
                      </span>
                      <button
                        type="button"
                        aria-pressed={r.flagged}
                        onClick={() => updateResp(q.id, { flagged: !r.flagged })}
                        className={`inline-flex min-h-[40px] items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold sm:min-h-[36px] sm:px-2 sm:py-0.5 ${
                          r.flagged
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            : "text-vibe-dim hover:bg-vibe-muted"
                        }`}
                      >
                        <Flag className="h-3 w-3" /> {r.flagged ? t.ielts.flagged : t.ielts.flag}
                      </button>
                    </div>
                    <p className={`mb-3 font-semibold text-vibe-ink ${fontSizeClass}`}>{q.prompt}</p>

                    {isChoice ? (
                      <div className="space-y-1.5">
                        {(normalizedOptionsByQuestionId.get(q.id) ?? []).map((opt, optIdx) => (
                          <label
                            key={`${opt.key}-${optIdx}`}
                            className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition ${
                              r.selectedOptions.includes(opt.key)
                                ? "border-vibe-primary bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] font-semibold"
                                : "border-vibe-border bg-vibe-canvas hover:border-vibe-border-strong"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`q-${q.id}`}
                              checked={r.selectedOptions.includes(opt.key)}
                              onChange={() =>
                                updateResp(q.id, {
                                  selectedOptions: [opt.key],
                                  responseText: opt.key,
                                })
                              }
                            />
                            {opt.key !== opt.label && (
                              <span className="font-mono text-xs font-bold">{opt.key}.</span>
                            )}
                            <span>{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    ) : q.type === "MULTIPLE_CHOICE" ? (
                      <div className="space-y-1.5">
                        {(normalizedOptionsByQuestionId.get(q.id) ?? []).map((opt, optIdx) => {
                          const checked = r.selectedOptions.includes(opt.key);
                          return (
                            <label
                              key={`${opt.key}-${optIdx}`}
                              className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition ${
                                checked
                                  ? "border-vibe-primary bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] font-semibold"
                                  : "border-vibe-border bg-vibe-canvas hover:border-vibe-border-strong"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = checked
                                    ? r.selectedOptions.filter((k) => k !== opt.key)
                                    : [...r.selectedOptions, opt.key];
                                  updateResp(q.id, {
                                    selectedOptions: next,
                                    responseText: next.join(", "),
                                  });
                                }}
                              />
                              {opt.key !== opt.label && (
                                <span className="font-mono text-xs font-bold">{opt.key}.</span>
                              )}
                              <span>{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          aria-label={t.ielts.typeAnswerPh}
                          className="vibe-input max-w-sm"
                          placeholder={t.ielts.typeAnswerPh}
                          value={r.responseText}
                          onChange={(e) => updateResp(q.id, { responseText: e.target.value })}
                        />
                        {q.maxWords && (
                          <span className="text-[11px] text-vibe-dim">
                            {t.exercises.maxWordsHint} {q.maxWords}{" "}
                            {pickCountUnit(q.maxWords, t.exercises.wordUnitSingular, t.exercises.wordsUnit, locale)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Floating Selection Tooltip (Highlight / Note / Bookmark) */}
      {selectionTooltip && (
        <SelectionFloatingTooltip
          state={selectionTooltip}
          defaultColor={hlColor}
          onPickColor={(c) => setHlColor(c)}
          onHighlight={(color) =>
            addMark({
              groupId: selectionTooltip.groupId,
              quote: selectionTooltip.quote,
              startOffset: selectionTooltip.startOffset,
              endOffset: selectionTooltip.endOffset,
              highlighted: true,
              color,
              bookmarked: false,
            })
          }
          onSaveNote={(note, color) => {
            addMark({
              groupId: selectionTooltip.groupId,
              quote: selectionTooltip.quote,
              startOffset: selectionTooltip.startOffset,
              endOffset: selectionTooltip.endOffset,
              highlighted: true,
              color,
              note,
              bookmarked: false,
            });
            setDrawerTab("highlights");
          }}
          onBookmark={() => {
            addMark({
              groupId: selectionTooltip.groupId,
              quote: selectionTooltip.quote,
              startOffset: selectionTooltip.startOffset,
              endOffset: selectionTooltip.endOffset,
              highlighted: false,
              color: hlColor,
              bookmarked: true,
            });
            setDrawerTab("bookmarks");
            setNotesOpen(true);
          }}
          onAddToVocab={
            mode === "PRACTICE" && enableVocabSection
              ? async () => {
                  const term = selectionTooltip.quote.trim().slice(0, 120);
                  setSelectionTooltip(null);
                  window.getSelection()?.removeAllRanges();
                  try {
                    const res = await fetch("/api/vocab/capture", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        term,
                        sourceAttemptId: attemptId,
                      }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok) {
                      setVocabToast({
                        kind: "success",
                        text: data.alreadySaved
                          ? `"${term}" — ${t.ielts.alreadyInHighlights}`
                          : `"${term}" — ${t.ielts.savedToHighlights}`,
                      });
                    } else {
                      setVocabToast({
                        kind: "error",
                        text: data.error ?? t.ielts.saveVocabFailed,
                      });
                    }
                    setTimeout(() => setVocabToast(null), 2600);
                  } catch {
                    setVocabToast({ kind: "error", text: t.ielts.saveVocabFailed });
                    setTimeout(() => setVocabToast(null), 2600);
                  }
                }
              : undefined
          }
          onClose={() => setSelectionTooltip(null)}
        />
      )}

      {vocabToast && (
        <div
          role={vocabToast.kind === "error" ? "alert" : "status"}
          aria-live={vocabToast.kind === "error" ? "assertive" : "polite"}
          className={`fixed bottom-16 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 truncate rounded-full px-4 py-2 text-xs font-bold shadow-xl ${
            vocabToast.kind === "error"
              ? "bg-red-950 text-red-200 ring-1 ring-red-500/40"
              : "bg-slate-900 text-emerald-300"
          }`}
        >
          {vocabToast.text}
        </div>
      )}

      {/* Existing Highlight / Note / Bookmark Floating Popover */}
      {activeMarkPopover && (
        <ActiveMarkFloatingPopover
          state={activeMarkPopover}
          marks={highlights}
          onUpdate={updateMark}
          onDelete={deleteMark}
          onClose={() => setActiveMarkPopover(null)}
        />
      )}

      {/* Slide-over Bookmarks, Notes & Scratchpad Drawer */}
      {enableExamNotes && notesOpen && (
        <NotesAndBookmarksDrawer
          activeTab={drawerTab}
          onTabChange={setDrawerTab}
          marks={highlights}
          groupMeta={groupMetaMap}
          scratchpad={scratchpad}
          onScratchpadChange={(val) => {
            setScratchpad(val);
            try {
              window.localStorage.setItem(`vibelms-notes-${attemptId}`, val);
            } catch {
              // Ignore
            }
          }}
          onJumpToMark={jumpToMark}
          onToggleBookmark={(m) => {
            if (!m.highlighted && !m.note) {
              deleteMark(m.id);
            } else {
              updateMark(m.id, { bookmarked: !m.bookmarked });
            }
          }}
          onDeleteMark={deleteMark}
          onClose={() => setNotesOpen(false)}
        />
      )}

      {/* Bottom Question Navigator Bar */}
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-vibe-border bg-vibe-surface/95 px-4 py-2 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
          <div className="flex flex-1 items-center gap-1 overflow-x-auto pb-0.5">
            {sectionQuestions.map(({ q, gi }) => {
              const r = responses[q.id];
              const answered = isAnswered(q.id);
              const flagged = Boolean(r?.flagged);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setActiveGroupIdx(gi);
                    setMobilePane("questions");
                    setTimeout(() => {
                      document.getElementById(`q-${q.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }, 50);
                  }}
                  className={`flex h-10 min-w-10 shrink-0 items-center justify-center rounded px-1 font-mono font-tabular text-[11px] font-bold transition sm:h-6 sm:min-w-6 sm:px-0.5 sm:text-[10px] ${
                    flagged
                      ? "bg-amber-400 text-slate-900"
                      : answered
                        ? "vibe-brand-bg"
                        : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:border-vibe-primary"
                  }`}
                >
                  {q.questionNumber}
                </button>
              );
            })}
          </div>
          <span className="hidden shrink-0 whitespace-nowrap font-tabular text-[11px] font-semibold text-vibe-dim sm:inline">
            {sectionQuestions.filter(({ q }) => isAnswered(q.id)).length}/{sectionQuestions.length} {t.ielts.answered}
          </span>
          {(currentSection.groups.length > 1 || sections.length > 1) && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={!canGoPrevPart}
                onClick={goPrevPart}
                className="vibe-btn-secondary vibe-btn-sm"
                aria-label={t.ielts.prevPartBtn}
                title={t.ielts.prevPartBtn}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{t.ielts.prevPartBtn}</span>
              </button>
              <button
                type="button"
                disabled={!canGoNextPart}
                onClick={goNextPart}
                className="vibe-btn-secondary vibe-btn-sm"
                aria-label={t.ielts.nextPartBtn}
                title={t.ielts.nextPartBtn}
              >
                <span className="hidden md:inline">
                  {activeGroupIdx < currentSection.groups.length - 1
                    ? t.ielts.nextPartBtn
                    : nextSkillInOrder
                      ? skillLabels[nextSkillInOrder]
                      : t.ielts.nextPartBtn}
                </span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </footer>

      {/* Review & Submit Checklist Modal */}
      <ModalDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title={t.ielts.keyboardShortcuts}
        subtitle={t.ielts.shortcutsSub}
      >
        <div className="space-y-2 text-sm">
          {[
            { keys: "Alt + N", desc: t.ielts.shortcutNextQ },
            { keys: "Alt + P", desc: t.ielts.shortcutPrevQ },
            { keys: "Alt + F", desc: t.ielts.shortcutFlagQ },
            { keys: "Alt + H", desc: t.ielts.shortcutHighlight },
          ].map((s) => (
            <div key={s.keys} className="flex items-center justify-between gap-2 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2">
              <span className="min-w-0 text-vibe-sub">{s.desc}</span>
              <kbd className="rounded bg-vibe-surface px-2 py-0.5 font-mono text-xs font-bold text-vibe-ink shadow-xs">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </ModalDialog>

      <ModalDialog
        open={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        title={t.ielts.reviewSubmitTitle}
        subtitle={t.ielts.reviewSubmitSub}
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {reviewStats.map((st) => {
              const isLockedBack = isSectionLockedBack({
                orderedSkills,
                currentSkill: activeSkill,
                targetSkill: st.skill,
                lockSections,
                mode,
              });
              return (
                <button
                  key={st.skill}
                  type="button"
                  disabled={isLockedBack}
                  onClick={() => {
                    if (isLockedBack) return;
                    setReviewModalOpen(false);
                    if (st.skill !== activeSkill) {
                      requestSkillChange(st.skill);
                    }
                  }}
                  className={`flex w-full items-center justify-between rounded-lg border border-vibe-border bg-vibe-canvas px-4 py-3 text-left transition ${
                    isLockedBack ? "cursor-not-allowed opacity-60" : "hover:border-vibe-primary"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-bold">
                      {isLockedBack && <Lock className="h-3.5 w-3.5 text-vibe-dim" />}
                      {skillLabels[st.skill]}
                    </div>
                    <div className="text-xs text-vibe-sub">
                      {st.answered}/{st.total} {t.ielts.answeredOf}
                      {st.flagged > 0 ? ` · ${st.flagged} ${t.ielts.flaggedUnit}` : ""}
                    </div>
                  </div>
                  {st.unanswered > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      <AlertCircle className="h-3 w-3" /> {st.unanswered} {t.ielts.leftUnit}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <Check className="h-3 w-3" /> {t.ielts.completeBadge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {hasActiveSpeaking && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              {t.ielts.speakingStillRecordingWarning}
            </div>
          )}
          {submitError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {submitError}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
            <Button type="button" onClick={() => setReviewModalOpen(false)}>
              {t.ielts.keepWorking}
            </Button>
            <Button
              type="button"
              variation="primary"
              isDisabled={hasActiveSpeaking}
              isLoading={submitting}
              onClick={() => executeSubmit(false)}
            >
              <Send className="mr-1.5 h-4 w-4" /> {t.ielts.submitFinal}
            </Button>
          </div>
        </div>
      </ModalDialog>

      {/* Locked Section Advance Confirmation Modal */}
      <ModalDialog
        open={pendingSkillSwitch !== null}
        onClose={() => {
          if (switchingSkill) return;
          pendingMarkJumpRef.current = null;
          setSubmitError(null);
          setPendingSkillSwitch(null);
        }}
        title={
          pendingSkillSwitch
            ? `${skillLabels[activeSkill]} → ${skillLabels[pendingSkillSwitch]}`
            : ""
        }
        subtitle={t.classrooms.strictSectionLock}
      >
        <div className="space-y-4">
          <p className="text-sm text-vibe-sub">{t.classrooms.strictSectionLockDesc}</p>
          {submitError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {submitError}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
            <Button
              type="button"
              isDisabled={switchingSkill}
              onClick={() => {
                pendingMarkJumpRef.current = null;
                setSubmitError(null);
                setPendingSkillSwitch(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              variation="primary"
              isLoading={switchingSkill}
              onClick={async () => {
                if (!pendingSkillSwitch || switchingSkill) return;
                const targetSkill = pendingSkillSwitch;
                const pendingJump = pendingMarkJumpRef.current;
                setSubmitError(null);
                setSwitchingSkill(true);
                const saved = await flushSave(false, targetSkill);
                setSwitchingSkill(false);
                if (!saved) {
                  setSubmitError(t.ielts.saveBeforeSwitchFailed);
                  return;
                }
                pendingMarkJumpRef.current = null;
                setActiveSkill(targetSkill);
                setActiveGroupIdx(pendingJump ? pendingJump.groupIdx : 0);
                setMobilePane("passage");
                setPendingSkillSwitch(null);
                if (pendingJump) {
                  setPulseMarkId(pendingJump.markId);
                  setTimeout(() => {
                    const el = document.querySelector(`[data-mark-id~="${pendingJump.markId}"]`);
                    el?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }, 80);
                  setTimeout(() => setPulseMarkId(null), 1800);
                }
              }}
            >
              {t.common.next}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}

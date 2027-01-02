"use client";

import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button } from "@aws-amplify/ui-react";
import {
  Headphones,
  BookOpen,
  PenTool,
  Mic,
  Highlighter,
  Sun,
  Moon,
  Contrast,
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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  X,
  MoreVertical,
  HelpCircle,
  Eye,
  RotateCcw,
  Pencil,
  ArrowLeft,
  Flag,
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
import {
  ModalDialog,
  isTopOverlayLayer,
  popOverlayLayer,
  pushOverlayLayer,
} from "@/components/ui";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { useVibeColorMode } from "@/components/providers/AmplifyThemeProvider";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { formatCountdown, getRemainingSeconds } from "@/lib/ielts/timer";
import { countWords } from "@/lib/ielts/answer-grader";
import { isSectionLockedBack } from "@/lib/ielts/exam-policy";
import { resolveWritingTaskSlots } from "@/lib/ielts/writing-slots";
import {
  OPTIONAL_WORD_BANK_TYPES,
  formatOptionDisplayLabel,
  hasActiveWordBank,
  isKeyOnlyOptionBank,
  resolveEffectiveOptions,
} from "@/lib/ielts/question-interaction";
import {
  getQuestionMarkSpan,
  getQuestionNumberSpan,
  type QuestionSpan,
} from "@/lib/ielts/question-numbering";
import { resolveListeningGroupLayout } from "@/lib/ielts/listening-layout";
import { stripMarkdownInline } from "@/lib/markdown/parse-markdown";
import {
  GroupInstructionRequirements,
  ObjectiveQuestionGroupRenderer,
  type ObjectiveQuestionItem,
} from "./ObjectiveQuestionRenderer";
import {
  normalizePassageMarks,
  type HighlightColor,
  type PassageMark,
} from "@/lib/ielts/passage-marks";
import {
  MarkdownContent,
  type MarkdownMarkConfig,
} from "@/components/ui/MarkdownContent";

type ExamContrastMode = "standard" | "dark" | "yellow";

function escapeCssAttrToken(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, "\\$&");
}

function isNodeInsideInteractiveSlot(node: Node | null): boolean {
  if (!node) return false;
  const el =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node.parentElement;
  return Boolean(
    el?.closest("input, select, textarea, button, [data-inline-slot-len]"),
  );
}

/**
 * Computes exact character offset inside `container` in `extractMarkdownPlainText` coordinates,
 * substituting `data-inline-slot-len` for embedded interactive Listening slot subtrees so
 * `<input>`/`<select>`/`<option>` DOM nodes never skew passage highlight offsets.
 */
function computePassageTextOffset(
  container: HTMLElement,
  targetNode: Node,
  targetOffset: number,
): number {
  if (!container.querySelector("[data-inline-slot-len]")) {
    const preRange = document.createRange();
    preRange.selectNodeContents(container);
    preRange.setEnd(targetNode, targetOffset);
    return preRange.toString().length;
  }

  let total = 0;
  const walk = (node: Node): boolean => {
    if (node === targetNode) {
      if (node.nodeType === Node.TEXT_NODE) {
        total += Math.min(targetOffset, (node.textContent ?? "").length);
        return true;
      }
      const children = node.childNodes;
      const limit = Math.min(targetOffset, children.length);
      for (let i = 0; i < limit; i += 1) {
        if (walk(children[i])) return true;
      }
      return true;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const slotLenAttr = (node as HTMLElement).getAttribute(
        "data-inline-slot-len",
      );
      if (slotLenAttr != null) {
        const parsed = Number.parseInt(slotLenAttr, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          total += parsed;
        }
        return false;
      }
    }

    if (node.nodeType === Node.TEXT_NODE) {
      total += (node.textContent ?? "").length;
      return false;
    }

    const children = node.childNodes;
    for (let i = 0; i < children.length; i += 1) {
      if (walk(children[i])) return true;
    }
    return false;
  };

  walk(container);
  return total;
}

/**
 * Extracts a validated passage selection snapshot in `extractMarkdownPlainText` coordinates.
 * Rejects any selection touching or spanning across an inline `[data-inline-slot-len]` input/select
 * so `<option>` labels can never corrupt `quote` or skew character offsets, and normalizes
 * `[\r\n\t]+` from `range.toString()` so cross-block / cross-`<br>` marks stay aligned.
 */
function extractPassageSelectionSnapshot(
  container: HTMLElement,
  range: Range,
): { quote: string; startOffset: number; endOffset: number } | null {
  if (!container.contains(range.commonAncestorContainer)) return null;
  if (
    isNodeInsideInteractiveSlot(range.startContainer) ||
    isNodeInsideInteractiveSlot(range.endContainer)
  ) {
    return null;
  }
  const slotNodes = container.querySelectorAll("[data-inline-slot-len]");
  for (let i = 0; i < slotNodes.length; i += 1) {
    if (range.intersectsNode(slotNodes[i])) {
      return null;
    }
  }

  const rawRangeText = range.toString();
  const trimmedRangeText = rawRangeText.trim();
  const normalizedQuote = trimmedRangeText.replace(/[\r\n\t]+/g, "");
  if (normalizedQuote.length < 2) return null;

  const leadingSpaces = rawRangeText.length - rawRangeText.trimStart().length;
  const trailingSpaces = rawRangeText.length - rawRangeText.trimEnd().length;
  const startOffset =
    computePassageTextOffset(container, range.startContainer, range.startOffset) +
    leadingSpaces;
  const endOffset = Math.max(
    startOffset + 1,
    computePassageTextOffset(container, range.endContainer, range.endOffset) -
      trailingSpaces,
  );

  return {
    quote: normalizedQuote,
    startOffset,
    endOffset,
  };
}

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
    taskNumber?: number;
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
        // When moving into a section BEFORE the previous section's scheduled deadline,
        // decrement dynamically from its budget instead of freezing at 60:00.
        if (s.skill === activeKey && prevDeadlineMs != null && nowMs < prevDeadlineMs && fallbackPrev) {
          const prevVal = fallbackPrev[s.skill] ?? s.durationSec;
          map[s.skill] = Math.max(0, prevVal - elapsedFallbackSec);
        } else {
          const windowStartMs = prevDeadlineMs != null ? Math.max(nowMs, prevDeadlineMs) : nowMs;
          const rem = Math.max(0, Math.floor((deadlineMs - windowStartMs) / 1000));
          const prevVal = fallbackPrev?.[s.skill];
          map[s.skill] =
            prevVal != null
              ? Math.min(s.durationSec, rem, prevVal)
              : Math.min(s.durationSec, rem);
        }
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
  activeSkillLabel,
  sectionBudgets,
  expiresAt,
  initialNowMs,
  sectionDeadlines,
  onExpire,
  onSectionExpire,
}: {
  activeSkill: ExamSection["skill"];
  activeSkillLabel: string;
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
          ? "bg-amber-700 text-white"
          : "vibe-brand-bg";

  return (
    <div className="flex items-center gap-1.5" role="timer" aria-live="off">
      {sectionBudgets.length > 1 && sectionRemainingSec != null && (
        <div
          className={`font-tabular flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-bold sm:px-2.5 ${
            sectionRemainingSec === 0
              ? "border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
              : "border-vibe-border bg-vibe-canvas text-vibe-sub"
          }`}
        >
          <span className="max-w-[5.5rem] truncate">{activeSkillLabel}:</span>
          <span className="font-mono">{formatCountdown(sectionRemainingSec)}</span>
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
  partialScope = null,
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
  previewMode = false,
  editHref = null,
  backHref = "/ielts",
}: {
  attemptId: string;
  testId?: string;
  testTitle: string;
  module: string;
  mode: "EXAM" | "PRACTICE";
  partialScope?: { selected: number; total: number } | null;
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
  previewMode?: boolean;
  editHref?: string | null;
  backHref?: string;
}) {
  const router = useRouter();
  const { colorMode } = useVibeColorMode();
  const { t, locale } = useLocale();
  const mobileMenuLayerId = useId();

  const [previewModeChoice, setPreviewModeChoice] = useState<"EXAM" | "PRACTICE">(mode);
  const [previewResetSeq, setPreviewResetSeq] = useState(0);
  const [previewClockSeedMs, setPreviewClockSeedMs] = useState<number>(() => initialNowMs ?? Date.now());
  const effectiveMode: "EXAM" | "PRACTICE" = previewMode ? previewModeChoice : mode;
  const effectiveLockSections = previewMode ? false : lockSections;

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
  const [contrastMode, setContrastMode] = useState<ExamContrastMode>(
    colorMode === "dark" ? "dark" : "standard",
  );
  const [spellCheck, setSpellCheck] = useState(effectiveMode === "PRACTICE");
  const [writingChecks, setWritingChecks] = useState<Record<string, boolean>>({});
  const [speakingScratchpads, setSpeakingScratchpads] = useState<Record<string, string>>({});
  const [speakingNavWarning, setSpeakingNavWarning] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "dirty" | "error">("saved");
  const [submitting, setSubmitting] = useState(false);
  const [isAutoSubmitting, setIsAutoSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [pendingSkillSwitch, setPendingSkillSwitch] = useState<
    "LISTENING" | "READING" | "WRITING" | "SPEAKING" | null
  >(null);
  const [switchingSkill, setSwitchingSkill] = useState(false);
  const pendingMarkJumpRef = useRef<{ groupIdx: number; markId: string } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [focusedQuestionId, setFocusedQuestionId] = useState<string | null>(null);
  const [listeningReviewSec, setListeningReviewSec] = useState<number | null>(null);

  // Hydrate scoped exam contrast & text size preferences from localStorage (never mutating global theme)
  useEffect(() => {
    try {
      const savedFont = window.localStorage.getItem("vibelms-ielts-font-scale");
      if (savedFont === "normal" || savedFont === "lg" || savedFont === "xl") {
        setFontScale(savedFont);
      }
      const savedContrast = window.localStorage.getItem("vibelms-ielts-contrast");
      if (savedContrast === "standard" || savedContrast === "dark" || savedContrast === "yellow") {
        setContrastMode(savedContrast);
      } else {
        setContrastMode(colorMode === "dark" ? "dark" : "standard");
      }
    } catch {
      // Storage unavailable
    }
  }, [colorMode]);

  const handleSetFontScale = useCallback((next: "normal" | "lg" | "xl") => {
    setFontScale(next);
    try {
      window.localStorage.setItem("vibelms-ielts-font-scale", next);
    } catch {
      // Ignore
    }
  }, []);

  const handleSetContrastMode = useCallback((next: ExamContrastMode) => {
    setContrastMode(next);
    try {
      window.localStorage.setItem("vibelms-ielts-contrast", next);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    setSpellCheck(effectiveMode === "PRACTICE");
  }, [effectiveMode]);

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
    pushOverlayLayer(mobileMenuLayerId, { lockScroll: false });
    const onPointerDown = (e: MouseEvent) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(mobileMenuLayerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
      popOverlayLayer(mobileMenuLayerId);
    };
  }, [mobileMenuOpen, mobileMenuLayerId]);
  const [scratchpad, setScratchpad] = useState("");
  const [expiredSkills, setExpiredSkills] = useState<Record<string, boolean>>({});
  const sectionBudgets = useMemo<SectionBudget[]>(
    () => sections.map((s) => ({ skill: s.skill, durationSec: s.durationSec })),
    [sections],
  );
  const totalExamDurationSec = useMemo(
    () => sections.reduce((sum, s) => sum + Math.max(60, s.durationSec), 0),
    [sections],
  );
  const effectiveExpiresAt = useMemo(() => {
    if (!previewMode) return expiresAt;
    if (effectiveMode !== "EXAM") return null;
    return new Date(previewClockSeedMs + totalExamDurationSec * 1000).toISOString();
  }, [previewMode, expiresAt, effectiveMode, previewClockSeedMs, totalExamDurationSec]);

  const effectiveSectionDeadlines = useMemo(() => {
    if (!previewMode) return sectionDeadlines;
    if (effectiveMode !== "EXAM") return undefined;
    const map: Record<string, string> = {};
    let cursor = previewClockSeedMs;
    for (const s of sections) {
      cursor += Math.max(60, s.durationSec) * 1000;
      map[s.skill] = new Date(cursor).toISOString();
    }
    return map;
  }, [previewMode, sectionDeadlines, effectiveMode, previewClockSeedMs, sections]);

  const normalizedOptionsByQuestionId = useMemo(() => {
    const map = new Map<string, Array<{ key: string; label: string }>>();
    for (const s of sections) {
      for (const g of s.groups) {
        for (const q of g.questions) {
          map.set(q.id, resolveEffectiveOptions(q.type, normalizeQuestionOptions(q.options)));
        }
      }
    }
    return map;
  }, [sections]);

  const writingSlotByGroupId = useMemo(() => {
    const map = new Map<string, { slot: 1 | 2; minWords: number; recommendedMinutes: number }>();
    const writingSec = sections.find((s) => s.skill === "WRITING");
    if (!writingSec) return map;
    const resolved = resolveWritingTaskSlots(
      writingSec.groups.map((g) => ({ label: g.title, promptMeta: g.promptMeta, group: g })),
    );
    for (const { item, slot } of resolved.slots) {
      const minWords =
        item.group.promptMeta?.minWords ?? (slot === 2 ? 250 : 150);
      const recommendedMinutes =
        item.group.promptMeta?.recommendedMinutes ?? (slot === 2 ? 40 : 20);
      map.set(item.group.id, { slot, minWords, recommendedMinutes });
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
  const [examAudioFolded, setExamAudioFolded] = useState(false);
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
    setSelectionTooltip(null);
    setActiveMarkPopover(null);
  }, [activeSkill, activeGroupIdx]);

  useEffect(() => {
    if (!hasActiveSpeaking) {
      setSpeakingNavWarning(false);
    }
  }, [hasActiveSpeaking]);

  // 2-minute CD-IELTS end-of-listening review countdown
  useEffect(() => {
    if (listeningReviewSec == null || listeningReviewSec <= 0) return;
    const id = setInterval(() => {
      setListeningReviewSec((prev) => (prev != null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [listeningReviewSec]);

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
    if (previewMode) return;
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
  }, [attemptId, previewMode]);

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
      if (previewMode) {
        setSaveStatus("saved");
        return true;
      }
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
            lockSections: effectiveLockSections,
            mode: effectiveMode,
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
    [attemptId, previewMode, skillByQuestionId, orderedSkills, effectiveLockSections, effectiveMode],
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
    if (previewMode) {
      setReviewModalOpen(false);
      setIsAutoSubmitting(false);
      setVocabToast({
        kind: "success",
        text: t.ielts.previewModeBannerTitle,
      });
      setTimeout(() => setVocabToast(null), 2600);
      return;
    }
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitError(null);
    setSubmitting(true);
    if (isAutoSubmit) setIsAutoSubmitting(true);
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
                lockSections: effectiveLockSections,
                mode: effectiveMode,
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
        setIsAutoSubmitting(false);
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
        setIsAutoSubmitting(false);
        setSubmitError(t.ielts.submitFailed);
      }
    } catch {
      submittedRef.current = false;
      setSubmitting(false);
      setIsAutoSubmitting(false);
      setSubmitError(t.ielts.submitFailed);
    }
  }, [
    attemptId,
    previewMode,
    skillByQuestionId,
    orderedSkills,
    effectiveLockSections,
    effectiveMode,
    router,
    t.ielts.submitFailed,
    t.ielts.previewModeBannerTitle,
  ]);

  const handleExamExpire = useCallback(() => {
    void executeSubmit(true);
  }, [executeSubmit]);

  const handleSectionExpire = useCallback((skill: ExamSection["skill"]) => {
    setExpiredSkills((prev) => (prev[skill] ? prev : { ...prev, [skill]: true }));
  }, []);

  // Warn before accidental tab close (disabled in interactive Preview Mode)
  useEffect(() => {
    if (previewMode) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!submittedRef.current && !exitingRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [previewMode]);

  async function handleSaveAndExit() {
    if (hasActiveSpeaking) {
      setSpeakingNavWarning(true);
      return;
    }
    if (previewMode) {
      router.push(backHref || "/ielts");
      return;
    }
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

  function handleResetPreview() {
    if (!previewMode) return;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (groupAudioRef.current) {
      groupAudioRef.current.pause();
      groupAudioRef.current.currentTime = 0;
    }
    setResponses({});
    setHighlights([]);
    setWritingChecks({});
    setSpeakingScratchpads({});
    setScratchpad("");
    setAudioPlayed(false);
    setAudioPlaying(false);
    setPlayedGroupIds([]);
    setPlayingGroupId(null);
    setPlayingGroupTitle(null);
    setListeningReviewSec(null);
    setExpiredSkills({});
    setDismissedTimeoutSkills({});
    setActiveSkill(safeInitialSkill);
    setActiveGroupIdx(0);
    setMobilePane("passage");
    setFocusedQuestionId(null);
    setPreviewClockSeedMs(Date.now());
    setPreviewResetSeq((n) => n + 1);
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
    if (previewMode) return;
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
        lockSections: effectiveLockSections,
        mode: effectiveMode,
      })
    ) {
      return;
    }
    if (gm.skill !== activeSkill) {
      if (hasActiveSpeaking) {
        setSpeakingNavWarning(true);
        return;
      }
      if (effectiveLockSections && effectiveMode === "EXAM" && !isRevision) {
        pendingMarkJumpRef.current = { groupIdx: gm.groupIdx, markId: mark.id };
        setPendingSkillSwitch(gm.skill);
        return;
      }
      setActiveSkill(gm.skill);
      if (!previewMode) setSaveStatus("dirty");
    } else if (gm.groupIdx !== activeGroupIdx && hasActiveSpeaking) {
      setSpeakingNavWarning(true);
      return;
    }
    setActiveGroupIdx(gm.groupIdx);
    const targetSec = sections.find((s) => s.skill === gm.skill);
    const targetGrp = targetSec?.groups[gm.groupIdx];
    const targetUsesRightInlineNotes =
      gm.skill === "LISTENING" &&
      Boolean(targetGrp?.mediaFile) &&
      Boolean(targetGrp?.passageText) &&
      resolveListeningGroupLayout({
        skill: gm.skill,
        hasMediaImage: Boolean(targetGrp?.mediaFile),
        passageText: targetGrp?.passageText,
        questions: (targetGrp?.questions ?? []).map((q) => ({
          id: q.id,
          questionNumber: q.questionNumber,
          type: q.type,
          prompt: q.prompt,
          options: normalizedOptionsByQuestionId.get(q.id) ?? [],
          maxWords: q.maxWords,
          points: q.points,
        })),
        getDisplayNumber: (q, idx) =>
          questionSpanById.get(q.id)?.start ?? q.questionNumber ?? idx + 1,
        groupInstructions: targetGrp?.instructions,
      }).inlineNotes.hasInlineNotes;
    setMobilePane(targetUsesRightInlineNotes ? "questions" : "passage");
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setNotesOpen(false);
    }
    setPulseMarkId(mark.id);
    setTimeout(() => {
      const el = document.querySelector(`[data-mark-id~="${escapeCssAttrToken(mark.id)}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    setTimeout(() => setPulseMarkId(null), 1800);
  }

  function capturePassageSelection(e?: React.SyntheticEvent) {
    if (!activeGroup || !activeGroup.passageText || !passageContainerRef.current) return;
    if (e && isNodeInsideInteractiveSlot(e.target as Node | null)) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const snapshot = extractPassageSelectionSnapshot(passageContainerRef.current, range);
    if (!snapshot) return;

    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    const coords = computePopoverCoords(rect, effectiveMode === "PRACTICE" ? 560 : 480, 180);

    setActiveMarkPopover(null);
    setSelectionTooltip({
      groupId: activeGroup.id,
      quote: snapshot.quote,
      startOffset: snapshot.startOffset,
      endOffset: snapshot.endOffset,
      ...coords,
    });
  }

  const openMarkPopoverFromElement = useCallback((el: HTMLElement, markIds: string[]) => {
    const rect = el.getBoundingClientRect();
    const coords = computePopoverCoords(rect, 290, 220);
    setSelectionTooltip(null);
    setActiveMarkPopover({ markIds, ...coords });
  }, []);

  const activeGroupId = activeGroup?.id ?? null;
  const activeGroupMarks = useMemo(
    () => (activeGroupId ? highlights.filter((h) => h.groupId === activeGroupId) : []),
    [highlights, activeGroupId],
  );
  const passageMarkConfig = useMemo<MarkdownMarkConfig>(
    () => ({
      marks: activeGroupMarks,
      pulseMarkId,
      onOpenMark: openMarkPopoverFromElement,
      labels: {
        highlight: t.ielts.markHighlight,
        note: t.ielts.markNote,
        bookmark: t.ielts.markBookmark,
      },
    }),
    [
      activeGroupMarks,
      pulseMarkId,
      openMarkPopoverFromElement,
      t.ielts.markHighlight,
      t.ielts.markNote,
      t.ielts.markBookmark,
    ],
  );

  const questionSpanById = useMemo(() => {
    const map = new Map<string, QuestionSpan>();
    for (const sec of sections) {
      let cursor = 1;
      for (const grp of sec.groups) {
        for (const q of grp.questions) {
          const span = getQuestionNumberSpan(q, cursor);
          map.set(q.id, span);
          cursor = span.end + 1;
        }
      }
    }
    return map;
  }, [sections]);

  const getQuestionTotalMarks = useCallback(
    (q: ExamQuestion) => questionSpanById.get(q.id)?.spanCount ?? getQuestionMarkSpan(q),
    [questionSpanById],
  );

  const getQuestionAnsweredMarks = useCallback(
    (q: ExamQuestion) => {
      const totalMarks = questionSpanById.get(q.id)?.spanCount ?? getQuestionMarkSpan(q);
      const r = responses[q.id];
      if (!r) return 0;
      if (totalMarks > 1 && q.type === "MULTIPLE_CHOICE") {
        const distinctSelected = new Set(
          (r.selectedOptions ?? []).map((o) => o.trim()).filter(Boolean),
        ).size;
        return Math.min(totalMarks, distinctSelected);
      }
      return r.responseText?.trim() || r.selectedOptions?.length || r.fileAssetId ? 1 : 0;
    },
    [questionSpanById, responses],
  );

  const reviewStats = useMemo(() => {
    return sections.map((sec) => {
      const qs = sec.groups.flatMap((g) => g.questions);
      const total = qs.reduce((sum, q) => sum + getQuestionTotalMarks(q), 0);
      const answered = qs.reduce((sum, q) => sum + getQuestionAnsweredMarks(q), 0);
      const flagged = qs.filter((q) => responses[q.id]?.flagged).length;
      return {
        skill: sec.skill,
        total,
        answered,
        unanswered: Math.max(0, total - answered),
        flagged,
      };
    });
  }, [sections, responses, getQuestionTotalMarks, getQuestionAnsweredMarks]);

  const fontSizeClass =
    fontScale === "xl"
      ? "text-[16.5px] leading-[1.68]"
      : fontScale === "lg"
        ? "text-[15px] leading-[1.62]"
        : "text-[13.5px] leading-[1.55]";
  const metaFontSizeClass =
    fontScale === "xl"
      ? "text-[13.5px] leading-snug"
      : fontScale === "lg"
        ? "text-[12.5px] leading-snug"
        : "text-xs leading-snug";

  const sectionQuestions = useMemo(
    () =>
      currentSection.groups.flatMap((g, gi) =>
        g.questions.map((q) => ({ q, gi })),
      ),
    [currentSection],
  );

  const focusedQIdx = useMemo(() => {
    if (sectionQuestions.length === 0) return 0;
    if (focusedQuestionId) {
      const found = sectionQuestions.findIndex((item) => item.q.id === focusedQuestionId);
      if (found >= 0) return found;
    }
    const firstInActiveGroup = sectionQuestions.findIndex((item) => item.gi === activeGroupIdx);
    return firstInActiveGroup >= 0 ? firstInActiveGroup : 0;
  }, [sectionQuestions, focusedQuestionId, activeGroupIdx]);

  const activeFocusedQId = sectionQuestions[focusedQIdx]?.q.id ?? null;
  const activeFocusedQSpan = useMemo<QuestionSpan | null>(() => {
    const entry = sectionQuestions[focusedQIdx];
    if (!entry) return null;
    return questionSpanById.get(entry.q.id) ?? getQuestionNumberSpan(entry.q, focusedQIdx + 1);
  }, [sectionQuestions, focusedQIdx, questionSpanById]);
  const activeFocusedQNum = activeFocusedQSpan?.start ?? null;

  const sectionTotalMarks = useMemo(
    () => sectionQuestions.reduce((sum, { q }) => sum + getQuestionTotalMarks(q), 0),
    [sectionQuestions, getQuestionTotalMarks],
  );
  const sectionAnsweredMarks = useMemo(
    () => sectionQuestions.reduce((sum, { q }) => sum + getQuestionAnsweredMarks(q), 0),
    [sectionQuestions, getQuestionAnsweredMarks],
  );

  // Reset focused question only when skill changes (NOT when stepping across passages in the same skill!)
  useEffect(() => {
    const firstId = currentSection.groups[0]?.questions[0]?.id ?? null;
    setFocusedQuestionId(firstId);
  }, [activeSkill, currentSection]);

  const jumpToQuestion = useCallback(
    (qId: string, gi: number, shouldFocusInput = true) => {
      if (gi !== activeGroupIdx && hasActiveSpeaking) {
        setSpeakingNavWarning(true);
        return;
      }
      setFocusedQuestionId(qId);
      setActiveGroupIdx(gi);
      setMobilePane("questions");
      setTimeout(() => {
        const card = document.getElementById(`q-${qId}`);
        if (!card) return;
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        if (shouldFocusInput) {
          const focusable = card.querySelector<HTMLElement>(
            'select:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), [data-question-focus-target]:not([disabled])',
          );
          focusable?.focus({ preventScroll: true });
        }
      }, 60);
    },
    [activeGroupIdx, hasActiveSpeaking],
  );

  const stepQuestion = useCallback(
    (delta: -1 | 1) => {
      if (sectionQuestions.length === 0) return;
      const nextIdx = Math.max(0, Math.min(sectionQuestions.length - 1, focusedQIdx + delta));
      const target = sectionQuestions[nextIdx];
      if (target) {
        jumpToQuestion(target.q.id, target.gi, true);
      }
    },
    [sectionQuestions, focusedQIdx, jumpToQuestion],
  );

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (!e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "n" || k === "p") {
      e.preventDefault();
      stepQuestion(k === "n" ? 1 : -1);
    } else if (k === "f") {
      e.preventDefault();
      const target = sectionQuestions[focusedQIdx];
      if (target && target.q.type !== "FREE_WRITING" && target.q.type !== "SPEAKING_AUDIO") {
        const curFlagged = Boolean(latestRef.current.responses[target.q.id]?.flagged);
        updateResp(target.q.id, { flagged: !curFlagged });
      }
    } else if (k === "h") {
      if (isNodeInsideInteractiveSlot(document.activeElement)) return;
      const sel = window.getSelection();
      if (
        !sel ||
        sel.isCollapsed ||
        sel.rangeCount === 0 ||
        !activeGroup?.passageText ||
        !passageContainerRef.current
      ) {
        return;
      }
      const range = sel.getRangeAt(0);
      const snapshot = extractPassageSelectionSnapshot(passageContainerRef.current, range);
      if (!snapshot) return;
      e.preventDefault();
      addMark({
        groupId: activeGroup.id,
        quote: snapshot.quote,
        startOffset: snapshot.startOffset,
        endOffset: snapshot.endOffset,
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

  const getGroupQuestionDisplayNumber = useCallback(
    (q: { id: string; questionNumber: number | null }, qIdxInGroup: number) => {
      const span = questionSpanById.get(q.id);
      if (span) return span.start;
      const secQIdx = sectionQuestions.findIndex((item) => item.q.id === q.id);
      return q.questionNumber ?? (secQIdx >= 0 ? secQIdx + 1 : qIdxInGroup + 1);
    },
    [questionSpanById, sectionQuestions],
  );

  const activeGroupNormalizedQuestions = useMemo<ObjectiveQuestionItem[]>(
    () =>
      (activeGroup?.questions ?? []).map((q) => ({
        id: q.id,
        questionNumber: q.questionNumber,
        type: q.type,
        prompt: q.prompt,
        options: normalizedOptionsByQuestionId.get(q.id) ?? [],
        maxWords: q.maxWords,
        points: q.points,
      })),
    [activeGroup, normalizedOptionsByQuestionId],
  );

  const activeGroupLayout = useMemo(
    () =>
      resolveListeningGroupLayout({
        skill: currentSection.skill,
        hasMediaImage: Boolean(activeGroup?.mediaFile),
        passageText: activeGroup?.passageText,
        questions: activeGroupNormalizedQuestions,
        getDisplayNumber: getGroupQuestionDisplayNumber,
        groupInstructions: activeGroup?.instructions,
      }),
    [
      currentSection.skill,
      activeGroup?.mediaFile,
      activeGroup?.passageText,
      activeGroup?.instructions,
      activeGroupNormalizedQuestions,
      getGroupQuestionDisplayNumber,
    ],
  );

  const inlineSlotNumberSet = useMemo(
    () => new Set(activeGroupLayout.inlineNotes.embeddedByNumber.keys()),
    [activeGroupLayout.inlineNotes.embeddedByNumber],
  );

  const isSplitLayout = activeGroupLayout.useSplitLayout;
  const currentSkillIndex = orderedSkills.indexOf(activeSkill);
  const nextSkillInOrder =
    currentSkillIndex >= 0 && currentSkillIndex < orderedSkills.length - 1
      ? orderedSkills[currentSkillIndex + 1]
      : null;
  const groupHighlights = activeGroup ? highlights.filter((h) => h.groupId === activeGroup.id && (h.highlighted || h.note)) : [];
  const groupBookmarks = activeGroup ? highlights.filter((h) => h.groupId === activeGroup.id && h.bookmarked) : [];
  const totalBookmarks = highlights.filter((h) => h.bookmarked).length;

  const renderInlineListeningSlot = (markerNumber: number) => {
    const q = activeGroupLayout.inlineNotes.embeddedByNumber.get(markerNumber);
    if (!q) return `[${markerNumber}]`;
    const r = responses[q.id] ?? {
      responseText: "",
      selectedOptions: [],
      fileAssetId: null,
      fileName: null,
      flagged: false,
    };
    const useDropdown =
      OPTIONAL_WORD_BANK_TYPES.has(q.type) && hasActiveWordBank(q.type, q.options);
    const keyOnly = useDropdown ? isKeyOnlyOptionBank(q.options) : false;
    const rawSelected = (r.selectedOptions[0] ?? r.responseText ?? "").trim();
    const matchedOpt = useDropdown
      ? q.options.find(
          (o) =>
            o.key.trim().toLowerCase() === rawSelected.toLowerCase() ||
            o.label.trim().toLowerCase() === rawSelected.toLowerCase(),
        )
      : null;
    const selectedKey = matchedOpt?.key ?? "";
    const isFocusedSlot = activeFocusedQId === q.id;
    const isFlagged = Boolean(r.flagged);
    const baseLabel = t.ielts.listeningJumpToQuestion.replace(
      "{num}",
      String(markerNumber),
    );
    const cleanPrompt = q.prompt ? stripMarkdownInline(q.prompt).trim() : "";
    const slotAriaLabel = cleanPrompt ? `${baseLabel} — ${cleanPrompt}` : baseLabel;

    return (
      <span
        id={`q-${q.id}`}
        data-inline-listening-slot={markerNumber}
        onClick={() => setFocusedQuestionId(q.id)}
        onFocusCapture={() => setFocusedQuestionId(q.id)}
        className={`vibe-inline-note-slot ${
          isFocusedSlot ? "vibe-inline-note-slot-focused" : ""
        } ${isFlagged ? "vibe-inline-note-slot-flagged" : ""}`}
      >
        <span className="vibe-inline-note-badge font-mono font-tabular">
          {markerNumber}
        </span>
        {useDropdown ? (
          <select
            aria-label={slotAriaLabel}
            title={
              matchedOpt
                ? stripMarkdownInline(formatOptionDisplayLabel(matchedOpt, keyOnly))
                : undefined
            }
            value={selectedKey}
            onChange={(e) => {
              const nextKey = e.target.value;
              updateResp(q.id, {
                selectedOptions: nextKey ? [nextKey] : [],
                responseText: nextKey,
              });
            }}
            className="vibe-inline-note-input vibe-inline-note-select"
          >
            <option value="">{t.ielts.selectOptionPlaceholder}</option>
            {q.options.map((opt, idx) => (
              <option key={`${opt.key}-${idx}`} value={opt.key}>
                {stripMarkdownInline(formatOptionDisplayLabel(opt, keyOnly))}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            spellCheck={effectiveMode !== "EXAM"}
            autoCorrect={effectiveMode === "EXAM" ? "off" : undefined}
            autoCapitalize={effectiveMode === "EXAM" ? "off" : undefined}
            autoComplete="off"
            aria-label={slotAriaLabel}
            placeholder={t.ielts.typeAnswerPh}
            value={r.responseText}
            onChange={(e) =>
              updateResp(q.id, {
                responseText: e.target.value,
                selectedOptions: [],
              })
            }
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter") {
                e.preventDefault();
                stepQuestion(1);
              }
            }}
            className="vibe-inline-note-input"
          />
        )}
        <button
          type="button"
          aria-pressed={isFlagged}
          aria-label={
            isFlagged
              ? `${baseLabel}: ${t.ielts.flagged}`
              : `${baseLabel}: ${t.ielts.flag}`
          }
          title={isFlagged ? t.ielts.flagged : t.ielts.flag}
          onClick={(e) => {
            e.stopPropagation();
            updateResp(q.id, { flagged: !isFlagged });
          }}
          className={`vibe-inline-note-flag ${
            isFlagged ? "vibe-inline-note-flag-active" : ""
          }`}
        >
          <Flag className="h-3 w-3" aria-hidden="true" />
        </button>
      </span>
    );
  };

  function selectGroupIdx(nextGi: number) {
    if (nextGi === activeGroupIdx) return;
    if (hasActiveSpeaking) {
      setSpeakingNavWarning(true);
      return;
    }
    setActiveGroupIdx(nextGi);
    setMobilePane("passage");
    const firstQId = currentSection.groups[nextGi]?.questions[0]?.id ?? null;
    if (firstQId) setFocusedQuestionId(firstQId);
  }

  function requestSkillChange(targetSkill: ExamSection["skill"]) {
    if (targetSkill === activeSkill) return;
    if (hasActiveSpeaking) {
      setSpeakingNavWarning(true);
      return;
    }
    if (
      isSectionLockedBack({
        orderedSkills,
        currentSkill: activeSkill,
        targetSkill,
        lockSections: effectiveLockSections,
        mode: effectiveMode,
      })
    ) {
      return;
    }
    if (effectiveLockSections && effectiveMode === "EXAM" && !isRevision) {
      setPendingSkillSwitch(targetSkill);
      return;
    }
    setActiveSkill(targetSkill);
    setActiveGroupIdx(0);
    setMobilePane("passage");
    if (!previewMode) setSaveStatus("dirty");
  }

  const canGoPrevPart = activeGroupIdx > 0;
  const canGoNextPart =
    activeGroupIdx < currentSection.groups.length - 1 || Boolean(nextSkillInOrder);

  function goPrevPart() {
    if (activeGroupIdx > 0) {
      selectGroupIdx(activeGroupIdx - 1);
    }
  }

  function goNextPart() {
    if (activeGroupIdx < currentSection.groups.length - 1) {
      selectGroupIdx(activeGroupIdx + 1);
    } else if (nextSkillInOrder) {
      requestSkillChange(nextSkillInOrder);
    }
  }

  function startSplitDrag(e: React.PointerEvent) {
    e.preventDefault();
    splitDragCleanupRef.current?.();
    const prevSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    const onMove = (ev: PointerEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const raw = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.max(32, Math.min(68, raw)));
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      document.body.style.userSelect = prevSelect;
      document.body.style.cursor = prevCursor;
      if (splitDragCleanupRef.current === cleanup) {
        splitDragCleanupRef.current = null;
      }
    };
    splitDragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
  }

  function handleSplitKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSplitPct((p) => Math.max(32, Math.round(p - 3)));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setSplitPct((p) => Math.min(68, Math.round(p + 3)));
    } else if (e.key === "Home") {
      e.preventDefault();
      setSplitPct(32);
    } else if (e.key === "End") {
      e.preventDefault();
      setSplitPct(68);
    } else if (e.key === "Enter" || e.key === "0") {
      e.preventDefault();
      setSplitPct(50);
    }
  }

  const contrastOptions: Array<{
    key: ExamContrastMode;
    label: string;
    short: string;
  }> = [
    { key: "standard", label: t.ielts.contrastDefault, short: "B/W" },
    { key: "dark", label: t.ielts.contrastDark, short: "W/B" },
    { key: "yellow", label: t.ielts.contrastYellow, short: "Y/B" },
  ];

  return (
    <div
      data-ielts-contrast={contrastMode}
      className={
        previewMode
          ? "flex min-h-[75vh] flex-col overflow-hidden rounded-xl border border-vibe-border bg-vibe-canvas text-vibe-ink lg:h-[calc(100dvh-6.5rem)]"
          : "flex min-h-screen flex-col bg-vibe-canvas text-vibe-ink lg:h-dvh lg:overflow-hidden"
      }
      onMouseDown={() => {
        if (selectionTooltip) setSelectionTooltip(null);
        if (activeMarkPopover) setActiveMarkPopover(null);
      }}
    >
      {/* Interactive Student Preview Banner (Staff Preview Route) */}
      {previewMode && (
        <div className="shrink-0 border-b border-vibe-primary/30 bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))] px-3 py-1.5 sm:px-4">
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="vibe-brand-bg inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
                <Eye className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-extrabold text-vibe-ink">
                  {t.ielts.previewModeBannerTitle}
                </div>
                <div className="hidden truncate text-[11px] text-vibe-sub md:block">
                  {t.ielts.previewModeBannerSub}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div
                className="vibe-segmented"
                role="group"
                aria-label={t.ielts.previewModeBannerTitle}
              >
                <button
                  type="button"
                  aria-pressed={effectiveMode === "EXAM"}
                  onClick={() => {
                    setPreviewModeChoice("EXAM");
                    setAudioPlaying(false);
                    setPlayingGroupId(null);
                    setPlayingGroupTitle(null);
                    setPreviewClockSeedMs(Date.now());
                  }}
                  className={`vibe-segmented-btn ${
                    effectiveMode === "EXAM" ? "vibe-segmented-btn-active" : ""
                  }`}
                >
                  {t.ielts.previewSwitchToExam}
                </button>
                <button
                  type="button"
                  aria-pressed={effectiveMode === "PRACTICE"}
                  onClick={() => {
                    setPreviewModeChoice("PRACTICE");
                    setAudioPlaying(false);
                    setPlayingGroupId(null);
                    setPlayingGroupTitle(null);
                  }}
                  className={`vibe-segmented-btn ${
                    effectiveMode === "PRACTICE" ? "vibe-segmented-btn-active" : ""
                  }`}
                >
                  {t.ielts.previewSwitchToPractice}
                </button>
              </div>
              <button
                type="button"
                onClick={handleResetPreview}
                className="vibe-btn-secondary vibe-btn-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" /> {t.ielts.previewResetBtn}
              </button>
              {editHref && (
                <Link href={editHref} className="vibe-btn-secondary vibe-btn-sm">
                  <Pencil className="h-3.5 w-3.5" /> {t.ielts.editTestAudio}
                </Link>
              )}
              {backHref && (
                <Link href={backHref} className="vibe-btn-ghost vibe-btn-sm">
                  <ArrowLeft className="h-3.5 w-3.5" /> {t.ielts.backToIelts}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sticky Top Exam Header */}
      <header className="sticky top-0 z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-vibe-border bg-vibe-surface px-3 py-2 shadow-xs sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate text-sm font-extrabold tracking-tight text-vibe-ink">
            {testTitle}
          </h1>
          <Badge size="small" variation={effectiveMode === "EXAM" ? "warning" : "info"} className="shrink-0 whitespace-nowrap">
            {effectiveMode === "EXAM" ? t.ielts.examBadge : t.ielts.practiceBadge} ·{" "}
            {module === "ACADEMIC" ? t.ielts.academicShort : t.ielts.generalShort}
          </Badge>
          {partialScope && (
            <Badge size="small" className="hidden shrink-0 whitespace-nowrap font-tabular sm:inline-flex">
              {t.ielts.partialAttemptBadge
                .replace("{selected}", String(partialScope.selected))
                .replace("{total}", String(partialScope.total))}
            </Badge>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2">
          {effectiveMode === "EXAM" && (
            <ExamCountdownClock
              key={previewMode ? `preview-${previewResetSeq}-${previewClockSeedMs}` : "live"}
              activeSkill={activeSkill}
              activeSkillLabel={skillLabels[activeSkill]}
              sectionBudgets={sectionBudgets}
              expiresAt={effectiveExpiresAt}
              initialNowMs={previewMode ? previewClockSeedMs : initialNowMs}
              sectionDeadlines={effectiveSectionDeadlines}
              onExpire={handleExamExpire}
              onSectionExpire={handleSectionExpire}
            />
          )}

          {enableExamNotes && (
            <button
              type="button"
              aria-expanded={notesOpen}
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
                onClick={() => handleSetFontScale(s)}
                className={`vibe-segmented-btn ${
                  fontScale === s ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {s === "normal" ? "A" : s === "lg" ? "A+" : "A++"}
              </button>
            ))}
          </div>

          <div
            className="vibe-segmented hidden md:inline-flex"
            role="group"
            aria-label={t.ielts.toggleContrastLabel}
          >
            {contrastOptions.map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={contrastMode === c.key}
                aria-label={c.label}
                title={c.label}
                onClick={() => handleSetContrastMode(c.key)}
                className={`vibe-segmented-btn ${
                  contrastMode === c.key ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {c.key === "standard" ? (
                  <Sun className="h-3.5 w-3.5" />
                ) : c.key === "dark" ? (
                  <Moon className="h-3.5 w-3.5" />
                ) : (
                  <Contrast className="h-3.5 w-3.5 text-amber-400" />
                )}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-expanded={shortcutsOpen}
            onClick={() => setShortcutsOpen((v) => !v)}
            className="vibe-icon-btn vibe-icon-btn-sm hidden sm:inline-flex"
            aria-label={t.ielts.keyboardShortcuts}
            title={t.ielts.keyboardShortcuts}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>

          {!previewMode && (
            <>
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
                <span className="hidden lg:inline">{t.ielts.saveAndExitBtn}</span>
              </button>
            </>
          )}

          {/* Compact Mobile Overflow Menu (< 640px) */}
          <div className="relative sm:hidden" ref={mobileMenuRef}>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={t.ielts.moreActionsLabel}
              title={t.ielts.moreActionsLabel}
              aria-haspopup="menu"
              aria-expanded={mobileMenuOpen}
              className="vibe-icon-btn vibe-icon-btn-sm"
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>
            {mobileMenuOpen && (
              <div
                role="menu"
                aria-label={t.ielts.moreActionsLabel}
                className="absolute right-0 z-40 mt-1.5 w-60 space-y-1 rounded-xl border border-vibe-border bg-vibe-surface p-2 shadow-xl"
              >
                {enableExamNotes && (
                  <button
                    type="button"
                    role="menuitem"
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
                    className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-vibe-ink hover:bg-vibe-muted"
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
                        onClick={() => handleSetFontScale(s)}
                        className={`vibe-segmented-btn ${
                          fontScale === s ? "vibe-segmented-btn-active" : ""
                        }`}
                      >
                        {s === "normal" ? "A" : s === "lg" ? "A+" : "A++"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5">
                  <span className="text-xs font-semibold text-vibe-sub">{t.ielts.toggleContrastLabel}</span>
                  <div
                    className="vibe-segmented"
                    role="group"
                    aria-label={t.ielts.toggleContrastLabel}
                  >
                    {contrastOptions.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        aria-pressed={contrastMode === c.key}
                        aria-label={c.label}
                        title={c.label}
                        onClick={() => handleSetContrastMode(c.key)}
                        className={`vibe-segmented-btn ${
                          contrastMode === c.key ? "vibe-segmented-btn-active" : ""
                        }`}
                      >
                        {c.key === "standard" ? (
                          <Sun className="h-3.5 w-3.5" />
                        ) : c.key === "dark" ? (
                          <Moon className="h-3.5 w-3.5" />
                        ) : (
                          <Contrast className="h-3.5 w-3.5 text-amber-400" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {!previewMode && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        void flushSave(true);
                        setMobileMenuOpen(false);
                      }}
                      className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-vibe-ink hover:bg-vibe-muted"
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
                        role="menuitem"
                        disabled={exiting || submitting}
                        onClick={() => {
                          setMobileMenuOpen(false);
                          void handleSaveAndExit();
                        }}
                        className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-vibe-ink hover:bg-vibe-muted disabled:opacity-50"
                      >
                        <LogOut className="h-3.5 w-3.5 text-vibe-sub" />
                        {t.ielts.saveAndExitBtn}
                      </button>
                    </div>
                  </>
                )}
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

      {/* Multi-Skill Switcher Bar (hidden for single-skill tests; Parts/Tasks live in the bottom navigator) */}
      {sections.length > 1 && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-vibe-border bg-vibe-surface px-3 py-1.5 sm:px-4">
          <div
            className="flex flex-wrap gap-1.5"
            role="tablist"
            aria-label={t.ielts.title}
            onKeyDown={(e) => {
              const unlockedSkills = sections
                .map((s) => s.skill)
                .filter(
                  (sk) =>
                    !isSectionLockedBack({
                      orderedSkills,
                      currentSkill: activeSkill,
                      targetSkill: sk,
                      lockSections: effectiveLockSections,
                      mode: effectiveMode,
                    }),
                );
              handleTabListKeyDown(e, unlockedSkills, activeSkill, (nextSkill) => {
                requestSkillChange(nextSkill);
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
                lockSections: effectiveLockSections,
                mode: effectiveMode,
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
                  onClick={() => requestSkillChange(sec.skill)}
                  aria-label={isLockedBack ? `${skillLabels[sec.skill]} ${t.ielts.lockedSectionSuffix}` : skillLabels[sec.skill]}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition sm:min-h-0 ${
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
                    <span className={`font-mono font-tabular text-[10px] ${active ? "opacity-85" : "text-vibe-dim"}`}>
                      {st.answered}/{st.total}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Keep EXAM Listening <audio> mounted at root so switching tabs never cuts off playback */}
      {effectiveMode === "EXAM" &&
        (listeningSection?.audioMode ?? "SINGLE") === "SINGLE" &&
        listeningSection?.audioFile && (
          <audio
            ref={audioRef}
            preload="metadata"
            className="hidden"
            src={`/api/files/${listeningSection.audioFile.id}`}
            onEnded={() => {
              setAudioPlaying(false);
              setListeningReviewSec(120);
            }}
            onError={() => {
              setAudioPlaying(false);
              setAudioLoading(false);
              setSubmitError(t.ielts.audioLoadError);
            }}
          />
        )}

      {effectiveMode === "EXAM" && listeningSection?.audioMode === "PER_SECTION" && (
        <audio
          ref={groupAudioRef}
          preload="metadata"
          className="hidden"
          onEnded={() => {
            setPlayingGroupId(null);
            setPlayingGroupTitle(null);
            const audioGroupIds = (listeningSection?.groups ?? [])
              .filter((g) => Boolean(g.audioFile))
              .map((g) => g.id);
            const allPlayed =
              audioGroupIds.length > 0 &&
              audioGroupIds.every((id) => latestRef.current.playedGroupIds.includes(id));
            if (allPlayed) {
              setListeningReviewSec(120);
            }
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
      {effectiveMode === "EXAM" &&
        ((audioPlaying && currentSection.skill !== "LISTENING") ||
          (playingGroupId !== null &&
            (currentSection.skill !== "LISTENING" || activeGroup?.id !== playingGroupId))) && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-vibe-border bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))] px-4 py-1.5 text-xs sm:px-6">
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
                className="h-10 w-24 cursor-pointer accent-[var(--vibe-primary,#1D4E89)] sm:h-auto sm:w-20"
              />
            </div>
          </div>
        )}

      {/* Listening Audio Bar — Practice Mode (Whole Test or Per-Section) with Word-Level Synced Transcript */}
      {currentSection.skill === "LISTENING" &&
        effectiveMode === "PRACTICE" &&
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
            <div className="shrink-0">
              <PracticeListeningPlayer
                title={playerTitle}
                audioFile={activePracticeAudio}
                fallbackTranscript={currentSection.transcript}
                fallbackTranscriptLabel={isPerSection ? t.ielts.combinedTranscriptLabel : null}
                vocabEnabled={enableVocabSection && !previewMode}
              />
            </div>
          );
        })()}

      {/* Listening Audio Bar — Exam Mode (Whole Test, Foldable) */}
      {currentSection.skill === "LISTENING" &&
        effectiveMode === "EXAM" &&
        (currentSection.audioMode ?? "SINGLE") === "SINGLE" &&
        currentSection.audioFile && (
          <div className="shrink-0 border-b border-vibe-border bg-[var(--vibe-primary-soft,rgba(29,78,137,0.06))] px-3 py-1.5 sm:px-4">
            <div className="w-full space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-vibe-brand">
                  <Headphones className="h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0 truncate">{t.ielts.skillListening}</span>
                  {!examAudioFolded && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      <Lock className="h-3 w-3" /> {t.ielts.playsOnce}
                    </span>
                  )}
                  {examAudioFolded && (
                    <ExamListeningProgressBar
                      audioRef={audioRef}
                      variant="timeOnly"
                      active={audioPlaying}
                    />
                  )}
                </div>
                <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                  {(!examAudioFolded || !audioPlayed) && (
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
                            if (!previewMode) {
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
                            }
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
                  )}
                  {!examAudioFolded && (
                    <>
                      <div className="flex min-w-[140px] max-w-sm flex-1 items-center">
                        <ExamListeningProgressBar
                          audioRef={audioRef}
                          active={audioPlaying}
                          completed={audioPlayed && !audioPlaying}
                          completedLabel={t.ielts.playedAudio}
                          idleLabel="00:00"
                          ariaLabel={t.ielts.seekAudioLabel}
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
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setAudioVolume(v);
                            if (audioRef.current) audioRef.current.volume = v;
                          }}
                          className="h-10 w-24 cursor-pointer accent-[var(--vibe-primary,#1D4E89)] sm:h-auto sm:w-16"
                          aria-label={t.ielts.audioVolumeLabel}
                        />
                      </div>
                    </>
                  )}
                  <button
                    type="button"
                    aria-expanded={!examAudioFolded}
                    aria-label={examAudioFolded ? t.ielts.expandAudioPlayer : t.ielts.foldAudioPlayer}
                    title={examAudioFolded ? t.ielts.expandAudioPlayer : t.ielts.foldAudioPlayer}
                    onClick={() => setExamAudioFolded((v) => !v)}
                    className="vibe-icon-btn vibe-icon-btn-sm"
                  >
                    {examAudioFolded ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronUp className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
              {!examAudioFolded && !audioPlayed && !audioPlaying && (
                <p className="text-[11px] font-medium text-vibe-sub">
                  {t.ielts.listeningReadyPrompt}
                </p>
              )}
            </div>
          </div>
        )}

      {/* Listening Audio Bar — Exam Mode (Per-Section, Foldable) */}
      {currentSection.skill === "LISTENING" &&
        effectiveMode === "EXAM" &&
        currentSection.audioMode === "PER_SECTION" &&
        activeGroup?.audioFile && (
          <div className="shrink-0 border-b border-vibe-border bg-[var(--vibe-primary-soft,rgba(29,78,137,0.06))] px-3 py-1.5 sm:px-4">
            <div className="w-full space-y-1.5">
              {(() => {
                const isThisPlaying = playingGroupId === activeGroup.id;
                const isThisPlayed = playedGroupIds.includes(activeGroup.id);
                const isOtherPlaying = playingGroupId !== null && !isThisPlaying;
                const isLoadingThis = groupAudioLoadingId === activeGroup.id;
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-vibe-brand">
                        <Headphones className="h-3.5 w-3.5 shrink-0" />
                        <span className="min-w-0 truncate">
                          {activeGroup.title || `${t.ielts.partUnit} ${activeGroupIdx + 1}`}
                        </span>
                        {!examAudioFolded && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            <Lock className="h-3 w-3" /> {t.ielts.playsOnce}
                          </span>
                        )}
                        {examAudioFolded && isThisPlaying && (
                          <ExamListeningProgressBar
                            audioRef={groupAudioRef}
                            variant="timeOnly"
                            active
                          />
                        )}
                      </div>
                      <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                        {(!examAudioFolded || !isThisPlayed) && (
                          <button
                            type="button"
                            disabled={isThisPlayed || isOtherPlaying || groupAudioLoadingId !== null}
                            onClick={() => {
                              if (!groupAudioRef.current || !activeGroup.audioFile || groupAudioLoadingId !== null) return;
                              const targetGroupId = activeGroup.id;
                              const targetGroupTitle = activeGroup.title || `${t.ielts.partUnit} ${activeGroupIdx + 1}`;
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
                                  if (!previewMode) {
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
                                  }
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
                        )}
                        {!examAudioFolded && (
                          <>
                            <div className="flex min-w-[140px] max-w-sm flex-1 items-center">
                              <ExamListeningProgressBar
                                audioRef={groupAudioRef}
                                active={isThisPlaying}
                                completed={isThisPlayed && !isThisPlaying}
                                completedLabel={t.ielts.playedAudio}
                                idleLabel="00:00"
                                ariaLabel={t.ielts.seekAudioLabel}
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
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  setAudioVolume(v);
                                  if (groupAudioRef.current) groupAudioRef.current.volume = v;
                                }}
                                className="h-10 w-24 cursor-pointer accent-[var(--vibe-primary,#1D4E89)] sm:h-auto sm:w-16"
                                aria-label={t.ielts.audioVolumeLabel}
                              />
                            </div>
                          </>
                        )}
                        <button
                          type="button"
                          aria-expanded={!examAudioFolded}
                          aria-label={examAudioFolded ? t.ielts.expandAudioPlayer : t.ielts.foldAudioPlayer}
                          title={examAudioFolded ? t.ielts.expandAudioPlayer : t.ielts.foldAudioPlayer}
                          onClick={() => setExamAudioFolded((v) => !v)}
                          className="vibe-icon-btn vibe-icon-btn-sm"
                        >
                          {examAudioFolded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronUp className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    {!examAudioFolded &&
                      (isOtherPlaying ? (
                        <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                          {t.ielts.listeningOtherPartPlaying}
                        </p>
                      ) : !isThisPlayed && !isThisPlaying ? (
                        <p className="text-[11px] font-medium text-vibe-sub">
                          {t.ielts.listeningReadyPrompt}
                        </p>
                      ) : null)}
                  </>
                );
              })()}
            </div>
          </div>
        )}

      {/* End-of-Listening 2-Minute CD-IELTS Review Banner */}
      {effectiveMode === "EXAM" &&
        currentSection.skill === "LISTENING" &&
        listeningReviewSec != null && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-emerald-300 bg-emerald-50 px-4 py-2 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 sm:px-6">
            <div className="flex items-center gap-2 font-semibold">
              <Clock className="h-4 w-4 shrink-0" />
              <span>{t.ielts.listeningReviewBanner}</span>
              <span className="rounded bg-emerald-200/80 px-2 py-0.5 font-mono font-tabular text-xs font-bold text-emerald-950 dark:bg-emerald-900/70 dark:text-emerald-100">
                {formatCountdown(listeningReviewSec)}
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
                onClick={() => setListeningReviewSec(null)}
                className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

      {/* Section Time-Up Cue in Multi-Skill Exam Mode */}
      {effectiveMode === "EXAM" &&
        sections.length > 1 &&
        Boolean(expiredSkills[activeSkill]) &&
        !dismissedTimeoutSkills[activeSkill] && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 sm:px-6">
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

      {/* Active Speaking Recording Navigation Warning */}
      {speakingNavWarning && hasActiveSpeaking && (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 sm:px-6"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{t.ielts.speakingDiscardWarning}</span>
          </div>
          <button
            type="button"
            aria-label={t.common.close}
            title={t.common.close}
            onClick={() => setSpeakingNavWarning(false)}
            className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Optional Section-Level Instructions Banner */}
      {currentSection.instructions?.trim() && (
        <div className="shrink-0 border-b border-vibe-border bg-vibe-canvas px-3 py-1.5 sm:px-4">
          <div className={`w-full font-medium text-vibe-sub ${metaFontSizeClass}`}>
            <MarkdownContent content={currentSection.instructions} inline />
          </div>
        </div>
      )}

      {/* Mobile Pane Toggle for Reading / Writing / Listening Diagram */}
      {isSplitLayout && (
        <div className="flex shrink-0 border-b border-vibe-border bg-vibe-surface px-4 py-2 lg:hidden">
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
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center justify-center gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-center text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
        >
          <span>{submitError}</span>
          {!previewMode && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void executeSubmit(false)}
              className="vibe-btn-danger vibe-btn-sm"
            >
              {t.ielts.retrySubmitBtn}
            </button>
          )}
        </div>
      )}

      {/* Main Workspace — 2-Column Split for Reading/Writing/Listening-Map, Spacious Single-Column for Listening Notes & Speaking */}
      <main
        className={
          isSplitLayout
            ? "flex w-full flex-1 flex-col px-2.5 py-2.5 pb-28 sm:px-4 sm:py-2.5 sm:pb-24 lg:min-h-0 lg:overflow-hidden lg:pb-2.5"
            : "w-full flex-1 px-2.5 py-3 pb-28 sm:px-4 sm:py-3.5 sm:pb-24 lg:min-h-0 lg:overflow-y-auto lg:pb-4"
        }
      >
        {activeGroup && (
          <div
            ref={splitContainerRef}
            className={
              isSplitLayout
                ? "flex flex-1 flex-col gap-3 lg:min-h-0 lg:flex-row lg:gap-0"
                : currentSection.skill === "LISTENING"
                  ? "mx-auto max-w-4xl space-y-3"
                  : "mx-auto max-w-5xl space-y-3.5"
            }
          >
            {/* Left Pane (Reading Passage / Writing Prompt & Chart / Listening Map & Diagram / Speaking Cue Card) */}
            {(isSplitLayout ||
              (currentSection.skill === "SPEAKING" && Boolean(activeGroup.passageText))) && (
              <div
                style={isSplitLayout ? { flexBasis: `calc(${splitPct}% - 5px)` } : undefined}
                className={`vibe-card flex min-w-0 shrink flex-col overflow-hidden ${
                  isSplitLayout ? "lg:h-full" : ""
                } ${
                  isSplitLayout && mobilePane !== "passage" ? "hidden lg:flex" : "flex"
                }`}
              >
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-vibe-border bg-vibe-canvas px-3.5 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-xs font-bold uppercase tracking-wider text-vibe-sub">
                      {activeGroup.title}
                    </span>
                    {currentSection.skill === "SPEAKING" && (() => {
                      const partNum = activeGroup.promptMeta?.part ?? Math.min(3, activeGroupIdx + 1);
                      const partBadge =
                        partNum === 2
                          ? t.ielts.speakingPartBadge2
                          : partNum >= 3
                            ? t.ielts.speakingPartBadge3
                            : t.ielts.speakingPartBadge1;
                      return (
                        <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                          {partBadge}
                        </Badge>
                      );
                    })()}
                  </div>
                  {activeGroup.passageText && !activeGroupLayout.inlineNotes.hasInlineNotes && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="hidden text-[11px] font-medium text-vibe-dim xl:inline">
                        {t.ielts.selectToMarkHint}
                      </span>
                      {enableExamNotes && groupBookmarks.length > 0 && (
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
                      {enableExamNotes && groupHighlights.length > 0 && (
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
                  className={`flex-1 overflow-y-auto p-3.5 sm:p-4 ${fontSizeClass}`}
                  onScroll={() => {
                    if (selectionTooltip) setSelectionTooltip(null);
                    if (activeMarkPopover) setActiveMarkPopover(null);
                  }}
                >
                  {activeGroup.instructions &&
                    currentSection.skill !== "READING" &&
                    currentSection.skill !== "LISTENING" && (
                      <GroupInstructionRequirements
                        instructions={activeGroup.instructions}
                        activeQuestionNumber={activeFocusedQNum}
                        activeQuestionSpan={activeFocusedQSpan}
                        metaFontSizeClass={metaFontSizeClass}
                        className="mb-3"
                      />
                    )}
                  {activeGroup.mediaFile && (
                    <VibeZoomableImage
                      src={`/api/files/${activeGroup.mediaFile.id}`}
                      alt={activeGroup.mediaFile.originalName}
                      className="w-full rounded-lg border border-vibe-border bg-white p-2"
                      containerClassName="mb-4 w-full"
                    />
                  )}
                  {activeGroup.passageText && !activeGroupLayout.inlineNotes.hasInlineNotes && (
                    <div
                      ref={passageContainerRef}
                      onMouseUp={capturePassageSelection}
                      onTouchEnd={capturePassageSelection}
                      className="prose-reading select-text text-vibe-ink"
                    >
                      <MarkdownContent
                        content={activeGroup.passageText}
                        markConfig={passageMarkConfig}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Draggable & Keyboard-Accessible Resize Handle on Desktop */}
            {isSplitLayout && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={t.ielts.resizePanesTooltip}
                aria-valuemin={32}
                aria-valuemax={68}
                aria-valuenow={Math.round(splitPct)}
                tabIndex={0}
                onPointerDown={startSplitDrag}
                onKeyDown={handleSplitKeyDown}
                onDoubleClick={() => setSplitPct(50)}
                className="vibe-resize-handle hidden lg:flex"
                title={t.ielts.resizePanesTooltip}
              />
            )}

            {/* Right Pane (or Single-Column Listening / Speaking Flow) */}
            <div
              style={isSplitLayout ? { flexBasis: `calc(${100 - splitPct}% - 5px)` } : undefined}
              className={`min-w-0 shrink space-y-3 ${
                isSplitLayout ? "lg:h-full lg:overflow-x-hidden lg:overflow-y-auto lg:pr-1" : ""
              } ${
                isSplitLayout && mobilePane !== "questions" ? "hidden lg:block" : "block"
              }`}
            >
              {currentSection.skill === "LISTENING" && !isSplitLayout && (
                <div className="vibe-card overflow-hidden">
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 bg-vibe-canvas px-4 py-2.5 ${
                      activeGroup.instructions ? "border-b border-vibe-border" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-vibe-ink">
                        {activeGroup.title}
                      </div>
                      {activeGroupLayout.inlineNotes.hasInlineNotes && (
                        <p className="mt-0.5 text-xs text-vibe-sub">
                          {t.ielts.listeningNotesInlineHint}
                        </p>
                      )}
                    </div>
                    {activeGroup.passageText && !activeGroupLayout.hideRedundantPassage && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="hidden text-[11px] font-medium text-vibe-dim md:inline">
                          {t.ielts.selectToMarkHint}
                        </span>
                        {enableExamNotes && groupBookmarks.length > 0 && (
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
                        {enableExamNotes && groupHighlights.length > 0 && (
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
                  {activeGroup.instructions && (
                    <div className="p-3">
                      <GroupInstructionRequirements
                        instructions={activeGroup.instructions}
                        activeQuestionNumber={activeFocusedQNum}
                        activeQuestionSpan={activeFocusedQSpan}
                        metaFontSizeClass={metaFontSizeClass}
                        variant="inset"
                      />
                    </div>
                  )}
                </div>
              )}

              {(currentSection.skill === "READING" ||
                (currentSection.skill === "LISTENING" && isSplitLayout)) &&
                activeGroup.instructions && (
                  <GroupInstructionRequirements
                    instructions={activeGroup.instructions}
                    activeQuestionNumber={activeFocusedQNum}
                    activeQuestionSpan={activeFocusedQSpan}
                    metaFontSizeClass={metaFontSizeClass}
                  />
                )}

              {/* Interactive Inline Listening Notes / Table Card (embedded [1]..[N] inputs) */}
              {currentSection.skill === "LISTENING" &&
                activeGroupLayout.inlineNotes.hasInlineNotes &&
                activeGroup.passageText && (
                  <div className="vibe-card p-4 sm:p-5">
                    {isSplitLayout && (
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border pb-2">
                        <span className="text-xs font-semibold text-vibe-sub">
                          {t.ielts.listeningNotesInlineHint}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {enableExamNotes && groupBookmarks.length > 0 && (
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
                          {enableExamNotes && groupHighlights.length > 0 && (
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
                      </div>
                    )}
                    <div
                      ref={passageContainerRef}
                      onMouseUp={capturePassageSelection}
                      onTouchEnd={capturePassageSelection}
                      className={`prose-reading select-text text-vibe-ink ${fontSizeClass}`}
                    >
                      <MarkdownContent
                        content={activeGroup.passageText}
                        markConfig={passageMarkConfig}
                        inlineSlotNumbers={inlineSlotNumberSet}
                        inlineSlotRenderer={renderInlineListeningSlot}
                      />
                    </div>
                  </div>
                )}

              {/* Non-inline Single-Column Listening Context Card (omitted when redundant with SharedOptionBankBlock) */}
              {currentSection.skill === "LISTENING" &&
                !isSplitLayout &&
                !activeGroupLayout.inlineNotes.hasInlineNotes &&
                !activeGroupLayout.hideRedundantPassage &&
                activeGroup.passageText && (
                  <div className="vibe-card p-4 sm:p-5">
                    <div
                      ref={passageContainerRef}
                      onMouseUp={capturePassageSelection}
                      onTouchEnd={capturePassageSelection}
                      className={`prose-reading select-text text-vibe-ink ${fontSizeClass}`}
                    >
                      <MarkdownContent
                        content={activeGroup.passageText}
                        markConfig={passageMarkConfig}
                      />
                    </div>
                  </div>
                )}

              {currentSection.skill === "SPEAKING" && !activeGroup.passageText && (() => {
                const partNum = activeGroup.promptMeta?.part ?? Math.min(3, activeGroupIdx + 1);
                const partBadge =
                  partNum === 2
                    ? t.ielts.speakingPartBadge2
                    : partNum >= 3
                      ? t.ielts.speakingPartBadge3
                      : t.ielts.speakingPartBadge1;
                return (
                  <div className="vibe-card flex flex-wrap items-center justify-between gap-2 p-4">
                    <div className="min-w-0">
                      <div className="font-bold text-vibe-ink">{activeGroup.title}</div>
                      {activeGroup.instructions && (
                        <div className={`mt-1 text-vibe-sub ${metaFontSizeClass}`}>
                          <MarkdownContent content={activeGroup.instructions} />
                        </div>
                      )}
                    </div>
                    <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                      {partBadge}
                    </Badge>
                  </div>
                );
              })()}

              {activeGroupLayout.inlineNotes.remainingQuestions.length > 0 && (
              <ObjectiveQuestionGroupRenderer
                questions={activeGroupLayout.inlineNotes.remainingQuestions}
                answers={responses}
                onChangeAnswer={(questionId, patch) => updateResp(questionId, patch)}
                groupInstructions={activeGroup.instructions}
                groupPassageText={activeGroup.passageText}
                getDisplayNumber={getGroupQuestionDisplayNumber}
                focusedQuestionId={activeFocusedQId}
                onFocusQuestion={setFocusedQuestionId}
                showFlag
                onToggleFlag={(questionId) => {
                  const curFlagged = Boolean(responses[questionId]?.flagged);
                  updateResp(questionId, { flagged: !curFlagged });
                }}
                fontSizeClass={fontSizeClass}
                metaFontSizeClass={metaFontSizeClass}
                surfaceVariant="exam"
                examStrictInput={effectiveMode === "EXAM"}
                renderCustomQuestion={(q, { displayNumber: displayQNum }) => {
                  const r = responses[q.id] ?? {
                    responseText: "",
                    selectedOptions: [],
                    fileAssetId: null,
                    fileName: null,
                    flagged: false,
                  };
                  const isFocusedCard = activeFocusedQId === q.id;

                  if (q.type === "FREE_WRITING") {
                    const wc = countWords(r.responseText);
                    const writingMeta = writingSlotByGroupId.get(activeGroup.id);
                    const minW = writingMeta?.minWords ?? activeGroup.promptMeta?.minWords ?? 150;
                    const recMin =
                      writingMeta?.recommendedMinutes ??
                      activeGroup.promptMeta?.recommendedMinutes ??
                      (minW >= 250 ? 40 : 20);
                    const paragraphs = r.responseText
                      .split(/\n\s*\n/)
                      .map((p) => p.trim())
                      .filter(Boolean).length;
                    const pct = Math.min(100, Math.round((wc / minW) * 100));
                    const effectiveSpellCheck = effectiveMode === "EXAM" ? false : spellCheck;

                    return (
                      <div
                        id={`q-${q.id}`}
                        onClick={() => setFocusedQuestionId(q.id)}
                        onFocusCapture={() => setFocusedQuestionId(q.id)}
                        className="vibe-card flex min-w-0 max-w-full flex-col p-5 lg:min-h-full"
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className={`break-words font-bold text-vibe-ink ${fontSizeClass}`}>
                              <MarkdownContent content={q.prompt} />
                            </div>
                            <div className="font-tabular text-[11px] text-vibe-dim">
                              {t.ielts.recommendedTimePrefix}: ~{recMin}{" "}
                              {pickCountUnit(recMin, t.ielts.minUnitSingular, t.ielts.minsUnit, locale)}
                              {effectiveMode === "PRACTICE" && (
                                <>
                                  {" "}· {paragraphs}{" "}
                                  {pickCountUnit(paragraphs, t.ielts.paragraphUnitSingular, t.ielts.paragraphsUnit, locale)} ·{" "}
                                  {r.responseText.length}{" "}
                                  {pickCountUnit(r.responseText.length, t.ielts.charUnitSingular, t.ielts.charsUnit, locale)}
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            {effectiveMode === "PRACTICE" && (
                              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-vibe-sub">
                                <input
                                  type="checkbox"
                                  checked={spellCheck}
                                  onChange={(e) => setSpellCheck(e.target.checked)}
                                />
                                {t.ielts.spellcheckLabel}
                              </label>
                            )}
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
                          rows={14}
                          spellCheck={effectiveSpellCheck}
                          autoCorrect={effectiveMode === "EXAM" ? "off" : undefined}
                          autoCapitalize={effectiveMode === "EXAM" ? "off" : undefined}
                          autoComplete="off"
                          aria-label={t.ielts.essayDraftPh}
                          className={`vibe-textarea min-h-[260px] flex-1 p-4 leading-relaxed ${fontSizeClass}`}
                          placeholder={t.ielts.essayDraftPh}
                          value={r.responseText}
                          onChange={(e) => updateResp(q.id, { responseText: e.target.value })}
                        />
                        {effectiveMode === "PRACTICE" && (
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
                        )}
                      </div>
                    );
                  }

                  if (q.type === "SPEAKING_AUDIO") {
                    const speakingPart = activeGroup.promptMeta?.part ?? Math.min(3, activeGroupIdx + 1);
                    const prepSec = activeGroup.promptMeta?.prepSec ?? (speakingPart === 2 ? 60 : 0);
                    const talkSec = activeGroup.promptMeta?.talkSec ?? (speakingPart === 2 ? 120 : 60);
                    return (
                      <div
                        id={`q-${q.id}`}
                        onClick={() => setFocusedQuestionId(q.id)}
                        onFocusCapture={() => setFocusedQuestionId(q.id)}
                        className={`vibe-card min-w-0 max-w-full p-5 transition ${
                          isFocusedCard ? "border-vibe-brand/50 ring-2 ring-vibe-brand/25" : ""
                        }`}
                      >
                        <div className="font-tabular text-xs font-bold text-vibe-secondary">
                          {t.ielts.questionUnit} {displayQNum}
                        </div>
                        <div className={`mt-1.5 break-words font-bold text-vibe-ink ${fontSizeClass}`}>
                          <MarkdownContent content={q.prompt} />
                        </div>
                        <SpeakingRecorder
                          key={`${q.id}-${previewResetSeq}`}
                          questionId={q.id}
                          prepSec={prepSec}
                          talkSec={talkSec}
                          existingFileId={r.fileAssetId}
                          existingFileName={r.fileName}
                          mode={effectiveMode}
                          isRevision={isRevision}
                          previewMode={previewMode}
                          showPart2Scratchpad={speakingPart === 2 || prepSec > 0}
                          scratchpadValue={speakingScratchpads[q.id] ?? ""}
                          onScratchpadChange={(val) =>
                            setSpeakingScratchpads((prev) => ({ ...prev, [q.id]: val }))
                          }
                          onRecordingStateChange={(active) =>
                            setActiveSpeakingIds((prev) =>
                              prev[q.id] === active ? prev : { ...prev, [q.id]: active },
                            )
                          }
                          onUploaded={(fileAssetId, fileName) =>
                            updateResp(q.id, {
                              fileAssetId,
                              fileName,
                              responseText: "",
                            })
                          }
                        />
                      </div>
                    );
                  }

                  return null;
                }}
              />
              )}
            </div>
          </div>
        )}
      </main>

      {/* Floating Selection Tooltip (Highlight / Note / Bookmark) */}
      {selectionTooltip && (
        <SelectionFloatingTooltip
          key={`${selectionTooltip.groupId}-${selectionTooltip.startOffset}-${selectionTooltip.endOffset}`}
          state={selectionTooltip}
          defaultColor={hlColor}
          enableNotes={enableExamNotes}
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
            if (enableExamNotes) setNotesOpen(true);
          }}
          onAddToVocab={
            effectiveMode === "PRACTICE" && enableVocabSection && !previewMode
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
          key={activeMarkPopover.markIds.join(",")}
          state={activeMarkPopover}
          marks={highlights}
          enableNotes={enableExamNotes}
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
          mode={effectiveMode}
          onScratchpadChange={(val) => {
            setScratchpad(val);
            if (!previewMode) {
              try {
                window.localStorage.setItem(`vibelms-notes-${attemptId}`, val);
              } catch {
                // Ignore
              }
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

      {/* Auto-Submit Fullscreen Overlay when Exam Timer Expires */}
      {isAutoSubmitting && (
        <div
          role="status"
          aria-live="assertive"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
        >
          <div className="vibe-card max-w-sm space-y-2 p-6 text-center shadow-2xl">
            <Clock className="mx-auto h-8 w-8 animate-pulse text-vibe-brand" />
            <div className="text-sm font-extrabold text-vibe-ink">
              {t.ielts.submittingExpiredOverlay}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Persistent CD-IELTS Part + Question Navigator Bar */}
      <footer
        className={`${
          previewMode ? "static" : "fixed inset-x-0 bottom-0 lg:static"
        } z-20 shrink-0 border-t border-vibe-border bg-vibe-surface/95 px-2.5 py-1.5 backdrop-blur sm:px-4`}
      >
        <div className="flex w-full items-center justify-between gap-2 sm:gap-3">
          <div className="flex flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
            {currentSection.groups.map((grp, gi) => {
              const isCurrentGroup = gi === activeGroupIdx;
              const isPerSecListening =
                currentSection.skill === "LISTENING" &&
                currentSection.audioMode === "PER_SECTION" &&
                Boolean(grp.audioFile);
              const isPartPlaying = isPerSecListening && playingGroupId === grp.id;
              const isPartPlayed = isPerSecListening && playedGroupIds.includes(grp.id);
              const grpWritingMeta =
                currentSection.skill === "WRITING" ? writingSlotByGroupId.get(grp.id) : null;
              const grpWritingWords =
                currentSection.skill === "WRITING"
                  ? grp.questions.reduce(
                      (sum, q) => sum + countWords(responses[q.id]?.responseText ?? ""),
                      0,
                    )
                  : 0;
              const grpWritingMet = Boolean(
                grpWritingMeta && grpWritingWords >= grpWritingMeta.minWords,
              );
              const grpShortLabel =
                currentSection.skill === "READING"
                  ? `${t.ielts.passageUnit} ${gi + 1}`
                  : currentSection.skill === "WRITING"
                    ? `${t.ielts.taskUnit} ${grpWritingMeta?.slot ?? gi + 1}`
                    : `${t.ielts.partUnit} ${gi + 1}`;
              return (
                <div
                  key={grp.id}
                  className={`flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-0.5 ${
                    isCurrentGroup
                      ? "bg-vibe-muted/70 ring-1 ring-vibe-border-strong"
                      : ""
                  }`}
                >
                  {currentSection.groups.length > 1 && (
                    <button
                      type="button"
                      onClick={() => selectGroupIdx(gi)}
                      className={`font-tabular inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-bold transition ${
                        isCurrentGroup
                          ? "text-vibe-brand"
                          : "text-vibe-dim hover:text-vibe-ink"
                      }`}
                    >
                      <span>{grpShortLabel}</span>
                      {grpWritingMeta && (
                        <span
                          className={`font-mono text-[10px] font-bold ${
                            grpWritingMet
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-vibe-dim"
                          }`}
                        >
                          {grpWritingWords}/{grpWritingMeta.minWords}
                        </span>
                      )}
                      {isPerSecListening &&
                        (effectiveMode === "EXAM" ? (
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
                  )}
                  {grp.questions.map((q) => {
                    const flatIdx = sectionQuestions.findIndex((item) => item.q.id === q.id);
                    const span =
                      questionSpanById.get(q.id) ??
                      getQuestionNumberSpan(q, flatIdx >= 0 ? flatIdx + 1 : 1);
                    const r = responses[q.id];
                    const answeredMarks = getQuestionAnsweredMarks(q);
                    const isFullyAnswered = answeredMarks >= span.spanCount;
                    const isPartiallyAnswered =
                      answeredMarks > 0 && answeredMarks < span.spanCount;
                    const flagged = Boolean(r?.flagged);
                    const isFocused = activeFocusedQId === q.id;
                    const baseAria = t.ielts.listeningJumpToQuestion.replace(
                      "{num}",
                      span.label,
                    );
                    const ariaStatusParts = [
                      baseAria,
                      isFullyAnswered
                        ? t.ielts.answered
                        : isPartiallyAnswered
                          ? `${answeredMarks}/${span.spanCount} ${t.ielts.answered}`
                          : "",
                      flagged ? t.ielts.flagged : "",
                    ].filter(Boolean);
                    const ariaStatus = ariaStatusParts.join(", ");

                    return (
                      <button
                        key={q.id}
                        type="button"
                        aria-label={ariaStatus}
                        title={ariaStatus}
                        aria-current={isFocused ? "step" : undefined}
                        onClick={() => jumpToQuestion(q.id, gi, true)}
                        className={`relative flex h-10 min-w-10 shrink-0 items-center justify-center whitespace-nowrap rounded-md font-mono font-tabular text-xs font-bold transition sm:h-6 sm:min-w-6 sm:text-[11px] ${
                          span.spanCount > 1 ? "px-2" : "px-1"
                        } ${
                          isFullyAnswered
                            ? "vibe-brand-bg"
                            : isPartiallyAnswered
                              ? "border border-vibe-brand bg-[var(--vibe-primary-soft,rgba(29,78,137,0.14))] text-vibe-brand"
                              : flagged
                                ? "border border-amber-500 bg-amber-100 text-amber-900 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-200"
                                : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:border-vibe-brand"
                        } ${
                          isFocused
                            ? "ring-2 ring-[var(--vibe-focus-ring)] ring-offset-1 ring-offset-vibe-surface"
                            : ""
                        }`}
                      >
                        {span.label}
                        {flagged && (
                          <span
                            aria-hidden="true"
                            className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full border border-vibe-surface bg-amber-400"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>

          <span className="hidden shrink-0 whitespace-nowrap font-tabular text-[11px] font-semibold text-vibe-dim md:inline">
            <span className="font-mono">
              {sectionAnsweredMarks}/{sectionTotalMarks}
            </span>{" "}
            {t.ielts.answered}
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            {sectionQuestions.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={focusedQIdx <= 0}
                  onClick={() => stepQuestion(-1)}
                  className="vibe-icon-btn vibe-icon-btn-sm"
                  aria-label={t.ielts.prevQuestionBtn}
                  title={t.ielts.prevQuestionBtn}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={focusedQIdx >= sectionQuestions.length - 1}
                  onClick={() => stepQuestion(1)}
                  className="vibe-icon-btn vibe-icon-btn-sm"
                  aria-label={t.ielts.nextQuestionBtn}
                  title={t.ielts.nextQuestionBtn}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            {(currentSection.groups.length > 1 || sections.length > 1) && (
              <>
                <button
                  type="button"
                  disabled={!canGoPrevPart}
                  onClick={goPrevPart}
                  className="vibe-btn-secondary vibe-btn-sm hidden sm:inline-flex"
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
                  className="vibe-btn-secondary vibe-btn-sm hidden sm:inline-flex"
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
              </>
            )}
          </div>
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
                lockSections: effectiveLockSections,
                mode: effectiveMode,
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
                    <div className="font-tabular text-xs text-vibe-sub">
                      <span className="font-mono">
                        {st.answered}/{st.total}
                      </span>{" "}
                      {t.ielts.answeredOf}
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
                    const el = document.querySelector(
                      `[data-mark-id~="${escapeCssAttrToken(pendingJump.markId)}"]`,
                    );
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

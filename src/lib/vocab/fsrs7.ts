import {
  DefaultScheduler,
  Rating,
  State,
  type DefaultSchedulerCardInput,
  type Grade,
  type ScheduleStatus,
} from "ts-fsrs";

export interface StoredFsrs7State {
  cardId: string;
  stability: number;
  stabilityFast: number;
  difficulty: number;
  state: number;
  scheduleStatus: string;
  scheduledDays: number;
  learningStep: number;
  reps: number;
  lapses: number;
  dueAt: Date;
  lastReviewAt: Date | null;
}

export interface NextReviewOutcome {
  stability: number;
  stabilityFast: number;
  difficulty: number;
  state: number;
  scheduleStatus: string;
  scheduledDays: number;
  learningStep: number;
  reps: number;
  lapses: number;
  dueAt: Date;
  lastReviewAt: Date;
  isMastered: boolean;
}

export type RatingValue = 1 | 2 | 3 | 4;

export const MIN_MASTERY_REPS = 2;
export const MIN_MASTERY_SCHEDULED_DAYS = 21;

export function isVocabProgressMastered(progress: {
  isMastered: boolean;
  reps: number;
}): boolean {
  return Boolean(progress.isMastered) && progress.reps >= MIN_MASTERY_REPS;
}

const GRADE_MAP: Record<RatingValue, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

let schedulerPromise: ReturnType<typeof DefaultScheduler<"FSRS-7">> | null = null;

export async function getFsrs7Scheduler() {
  if (!schedulerPromise) {
    schedulerPromise = DefaultScheduler({
      version: "FSRS-7",
      desiredRetention: 0.9,
      maximumInterval: 36500,
      enableFuzz: false,
      enableShortTerm: true,
    }).catch((err) => {
      schedulerPromise = null;
      throw err;
    });
  }
  return schedulerPromise;
}

function normalizeFsrsState(state: number): State {
  if (state === State.Learning || state === State.Review || state === State.Relearning) {
    return state;
  }
  return State.New;
}

function normalizeScheduleStatus(status: string): ScheduleStatus {
  if (status === "learning" || status === "review") return status;
  return "new";
}

function toSchedulerCard(
  existing: StoredFsrs7State | null,
  cardId: string,
  now: Date,
  scheduler: Awaited<ReturnType<typeof getFsrs7Scheduler>>,
): { inputCard: DefaultSchedulerCardInput<"FSRS-7">; evalNow: Date } {
  if (!existing || existing.reps === 0) {
    return { inputCard: scheduler.newCard({ now, cardId }), evalNow: now };
  }
  const evalNow =
    existing.lastReviewAt && existing.lastReviewAt.getTime() > now.getTime()
      ? existing.lastReviewAt
      : now;
  const safeLastReviewAt =
    existing.lastReviewAt ??
    (existing.dueAt.getTime() <= evalNow.getTime() ? existing.dueAt : evalNow);
  return {
    evalNow,
    inputCard: {
      cardId: existing.cardId || cardId,
      stability: existing.stability,
      stabilityFast: existing.stabilityFast,
      difficulty: existing.difficulty,
      state: normalizeFsrsState(existing.state),
      scheduleStatus: normalizeScheduleStatus(existing.scheduleStatus),
      scheduledDays: existing.scheduledDays,
      learningStep: existing.learningStep,
      reps: existing.reps,
      lapses: existing.lapses,
      dueAt: existing.dueAt,
      lastReviewAt: safeLastReviewAt,
    },
  };
}

export async function warmFsrs7Scheduler(): Promise<void> {
  await getFsrs7Scheduler();
}

export async function reviewWithFsrs7(
  existing: StoredFsrs7State | null,
  cardId: string,
  rating: RatingValue,
  now: Date = new Date(),
): Promise<NextReviewOutcome> {
  const scheduler = await getFsrs7Scheduler();
  const { inputCard, evalNow } = toSchedulerCard(existing, cardId, now, scheduler);
  const grade = GRADE_MAP[rating];
  const res = scheduler.review({ card: inputCard, now: evalNow, grade });
  const c = res.card;
  const scheduledDays = Number(c.scheduledDays ?? 0);
  const stateNum = Number(c.state ?? 0);
  const reps = Number(c.reps ?? 0);

  return {
    stability: Number(c.stability ?? 0),
    stabilityFast: Number(c.stabilityFast ?? 0),
    difficulty: Number(c.difficulty ?? 0),
    state: stateNum,
    scheduleStatus: String(c.scheduleStatus ?? "learning"),
    scheduledDays,
    learningStep: Number(c.learningStep ?? 0),
    reps,
    lapses: Number(c.lapses ?? 0),
    dueAt: c.dueAt instanceof Date ? c.dueAt : new Date(c.dueAt),
    lastReviewAt: evalNow,
    isMastered:
      stateNum === 2 &&
      scheduledDays >= MIN_MASTERY_SCHEDULED_DAYS &&
      reps >= MIN_MASTERY_REPS,
  };
}

export async function previewFsrs7Intervals(
  existing: StoredFsrs7State | null,
  cardId: string,
  now: Date = new Date(),
  locale: "en" | "vi" = "en",
): Promise<Record<RatingValue, string>> {
  const scheduler = await getFsrs7Scheduler();
  const { inputCard, evalNow } = toSchedulerCard(existing, cardId, now, scheduler);
  const previewFor = (rating: RatingValue): string => {
    const res = scheduler.review({ card: inputCard, now: evalNow, grade: GRADE_MAP[rating] });
    const dueAt = res.card.dueAt instanceof Date ? res.card.dueAt : new Date(res.card.dueAt);
    return formatFsrsInterval(dueAt, now, locale);
  };
  return {
    1: previewFor(1),
    2: previewFor(2),
    3: previewFor(3),
    4: previewFor(4),
  };
}

export function formatFsrsInterval(
  dueAt: Date,
  now: Date = new Date(),
  locale: "en" | "vi" = "en",
): string {
  const diffMin = Math.max(1, Math.round((dueAt.getTime() - now.getTime()) / 60_000));
  if (diffMin < 60) {
    return locale === "vi" ? `${diffMin} phút` : `${diffMin}m`;
  }
  const diffHr = diffMin / 60;
  if (diffHr < 23.5) {
    const hrs = Math.round(diffHr);
    return locale === "vi" ? `${hrs} giờ` : `${hrs}h`;
  }
  const diffDays = diffHr / 24;
  if (diffDays < 30) {
    const days = Math.max(1, Math.round(diffDays));
    return locale === "vi" ? `${days} ngày` : `${days}d`;
  }
  const diffMo = diffDays / 30;
  if (diffMo < 12) {
    const label = diffMo.toFixed(diffMo < 3 ? 1 : 0);
    return locale === "vi" ? `${label} tháng` : `${label}mo`;
  }
  const yrs = (diffDays / 365).toFixed(1);
  return locale === "vi" ? `${yrs} năm` : `${yrs}y`;
}

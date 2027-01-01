import { DefaultScheduler, Rating, type Grade } from "ts-fsrs";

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
    });
  }
  return schedulerPromise;
}

function toSchedulerCard(
  existing: StoredFsrs7State | null,
  cardId: string,
  now: Date,
  scheduler: Awaited<ReturnType<typeof getFsrs7Scheduler>>,
) {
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
      state: existing.state,
      scheduleStatus: existing.scheduleStatus,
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = scheduler.review({ card: inputCard as any, now: evalNow, grade });
  const c = res.card;
  const scheduledDays = Number(c.scheduledDays ?? 0);
  const stateNum = Number(c.state ?? 0);

  return {
    stability: Number(c.stability ?? 0),
    stabilityFast: Number(c.stabilityFast ?? 0),
    difficulty: Number(c.difficulty ?? 0),
    state: stateNum,
    scheduleStatus: String(c.scheduleStatus ?? "learning"),
    scheduledDays,
    learningStep: Number(c.learningStep ?? 0),
    reps: Number(c.reps ?? 0),
    lapses: Number(c.lapses ?? 0),
    dueAt: c.dueAt instanceof Date ? c.dueAt : new Date(c.dueAt),
    lastReviewAt: evalNow,
    isMastered: stateNum === 2 && scheduledDays >= 21,
  };
}

export async function previewFsrs7Intervals(
  existing: StoredFsrs7State | null,
  cardId: string,
  now: Date = new Date(),
): Promise<Record<RatingValue, string>> {
  const scheduler = await getFsrs7Scheduler();
  const { inputCard, evalNow } = toSchedulerCard(existing, cardId, now, scheduler);
  const previewFor = (rating: RatingValue): string => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = scheduler.review({ card: inputCard as any, now: evalNow, grade: GRADE_MAP[rating] });
    const dueAt = res.card.dueAt instanceof Date ? res.card.dueAt : new Date(res.card.dueAt);
    return formatFsrsInterval(dueAt, now);
  };
  return {
    1: previewFor(1),
    2: previewFor(2),
    3: previewFor(3),
    4: previewFor(4),
  };
}

export function formatFsrsInterval(dueAt: Date, now: Date = new Date()): string {
  const diffMin = Math.max(1, Math.round((dueAt.getTime() - now.getTime()) / 60_000));
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = diffMin / 60;
  if (diffHr < 23.5) return `${Math.round(diffHr)}h`;
  const diffDays = diffHr / 24;
  if (diffDays < 30) return `${Math.max(1, Math.round(diffDays))}d`;
  const diffMo = diffDays / 30;
  if (diffMo < 12) return `${diffMo.toFixed(diffMo < 3 ? 1 : 0)}mo`;
  return `${(diffDays / 365).toFixed(1)}y`;
}

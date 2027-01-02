export type IeltsModule = "ACADEMIC" | "GENERAL_TRAINING";

export interface ConversionRange {
  min: number;
  max: number;
  band: number;
}

export const LISTENING_BAND_TABLE: readonly ConversionRange[] = [
  { min: 39, max: 40, band: 9.0 },
  { min: 37, max: 38, band: 8.5 },
  { min: 35, max: 36, band: 8.0 },
  { min: 32, max: 34, band: 7.5 },
  { min: 30, max: 31, band: 7.0 },
  { min: 26, max: 29, band: 6.5 },
  { min: 23, max: 25, band: 6.0 },
  { min: 18, max: 22, band: 5.5 },
  { min: 16, max: 17, band: 5.0 },
  { min: 13, max: 15, band: 4.5 },
  { min: 11, max: 12, band: 4.0 },
  { min: 8, max: 10, band: 3.5 },
  { min: 6, max: 7, band: 3.0 },
  { min: 4, max: 5, band: 2.5 },
  { min: 3, max: 3, band: 2.0 },
  { min: 2, max: 2, band: 1.5 },
  { min: 1, max: 1, band: 1.0 },
  { min: 0, max: 0, band: 0.0 },
];

export const ACADEMIC_READING_BAND_TABLE: readonly ConversionRange[] = [
  { min: 39, max: 40, band: 9.0 },
  { min: 37, max: 38, band: 8.5 },
  { min: 35, max: 36, band: 8.0 },
  { min: 33, max: 34, band: 7.5 },
  { min: 30, max: 32, band: 7.0 },
  { min: 27, max: 29, band: 6.5 },
  { min: 23, max: 26, band: 6.0 },
  { min: 19, max: 22, band: 5.5 },
  { min: 15, max: 18, band: 5.0 },
  { min: 13, max: 14, band: 4.5 },
  { min: 10, max: 12, band: 4.0 },
  { min: 8, max: 9, band: 3.5 },
  { min: 6, max: 7, band: 3.0 },
  { min: 4, max: 5, band: 2.5 },
  { min: 3, max: 3, band: 2.0 },
  { min: 2, max: 2, band: 1.5 },
  { min: 1, max: 1, band: 1.0 },
  { min: 0, max: 0, band: 0.0 },
];

export const GENERAL_READING_BAND_TABLE: readonly ConversionRange[] = [
  { min: 40, max: 40, band: 9.0 },
  { min: 39, max: 39, band: 8.5 },
  { min: 37, max: 38, band: 8.0 },
  { min: 36, max: 36, band: 7.5 },
  { min: 34, max: 35, band: 7.0 },
  { min: 32, max: 33, band: 6.5 },
  { min: 30, max: 31, band: 6.0 },
  { min: 27, max: 29, band: 5.5 },
  { min: 23, max: 26, band: 5.0 },
  { min: 19, max: 22, band: 4.5 },
  { min: 15, max: 18, band: 4.0 },
  { min: 12, max: 14, band: 3.5 },
  { min: 9, max: 11, band: 3.0 },
  { min: 6, max: 8, band: 2.5 },
  { min: 4, max: 5, band: 2.0 },
  { min: 2, max: 3, band: 1.5 },
  { min: 1, max: 1, band: 1.0 },
  { min: 0, max: 0, band: 0.0 },
];

function lookupBand(rawScore: number, maxScore: number, table: readonly ConversionRange[]): number {
  if (!Number.isFinite(rawScore) || !Number.isFinite(maxScore) || maxScore <= 0) return 0;
  if (rawScore <= 0) return 0;
  // Scale proportionally when a practice test has fewer than 40 objective questions
  const scaled = maxScore === 40 ? Math.round(rawScore) : Math.round((rawScore / maxScore) * 40);
  // Any positive earned score receives at least Band 1.0 (Band 0.0 is strictly "did not attempt")
  const clamped = Math.max(1, Math.min(40, scaled));
  for (const row of table) {
    if (clamped >= row.min && clamped <= row.max) return row.band;
  }
  return 0;
}

export function rawToListeningBand(rawScore: number, maxScore = 40): number {
  return lookupBand(rawScore, maxScore, LISTENING_BAND_TABLE);
}

export function rawToReadingBand(rawScore: number, module: IeltsModule, maxScore = 40): number {
  const table = module === "GENERAL_TRAINING" ? GENERAL_READING_BAND_TABLE : ACADEMIC_READING_BAND_TABLE;
  return lookupBand(rawScore, maxScore, table);
}

/**
 * Official IELTS half-band rounding:
 * - fraction < 0.25 -> whole band (.0)
 * - 0.25 <= fraction < 0.75 -> half band (.5)
 * - fraction >= 0.75 -> next whole band (+1.0)
 */
export function roundIeltsBand(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.max(0, Math.min(9, raw));
  const whole = Math.floor(clamped);
  const frac = Number((clamped - whole).toFixed(6));
  if (frac < 0.25) return whole;
  if (frac < 0.75) return whole + 0.5;
  return whole + 1;
}

export interface WritingTaskCriteria {
  taskAchievement: number;
  coherenceCohesion: number;
  lexicalResource: number;
  grammaticalRange: number;
}

export interface SpeakingCriteria {
  fluencyCoherence: number;
  lexicalResource: number;
  grammaticalRange: number;
  pronunciation: number;
}

export function computeWritingTaskBand(criteria: WritingTaskCriteria): number {
  const avg =
    (criteria.taskAchievement +
      criteria.coherenceCohesion +
      criteria.lexicalResource +
      criteria.grammaticalRange) /
    4;
  return roundIeltsBand(avg);
}

export function computeOverallWritingBand(
  task1Band: number | null | undefined,
  task2Band: number | null | undefined,
): number | null {
  const hasT1 = typeof task1Band === "number" && Number.isFinite(task1Band);
  const hasT2 = typeof task2Band === "number" && Number.isFinite(task2Band);
  if (!hasT1 && !hasT2) return null;
  if (hasT1 && !hasT2) return roundIeltsBand(task1Band);
  if (!hasT1 && hasT2) return roundIeltsBand(task2Band);
  return roundIeltsBand(((task1Band as number) + 2 * (task2Band as number)) / 3);
}

export function computeSpeakingBand(criteria: SpeakingCriteria): number {
  const avg =
    (criteria.fluencyCoherence +
      criteria.lexicalResource +
      criteria.grammaticalRange +
      criteria.pronunciation) /
    4;
  return roundIeltsBand(avg);
}

export function computeOverallIeltsBand(bands: {
  listening?: number | null;
  reading?: number | null;
  writing?: number | null;
  speaking?: number | null;
}): { overall: number | null; isProvisional: boolean; countedSkills: number } {
  const available = [bands.listening, bands.reading, bands.writing, bands.speaking].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  if (available.length === 0) {
    return { overall: null, isProvisional: true, countedSkills: 0 };
  }
  const avg = available.reduce((sum, v) => sum + v, 0) / available.length;
  return {
    overall: roundIeltsBand(avg),
    isProvisional: available.length < 4,
    countedSkills: available.length,
  };
}

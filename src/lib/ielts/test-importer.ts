import type {
  IeltsBuilderGroup,
  IeltsBuilderQuestion,
  IeltsBuilderSection,
} from "@/components/ielts/IeltsTestBuilder";

export type IeltsSkillKey = "LISTENING" | "READING" | "WRITING" | "SPEAKING";
export type IeltsModuleKey = "ACADEMIC" | "GENERAL_TRAINING";

export interface ImportedIeltsTest {
  title: string;
  description: string;
  module: IeltsModuleKey;
  sections: IeltsBuilderSection[];
}

export interface IeltsParseResult {
  test: ImportedIeltsTest | null;
  errors: string[];
  warnings: string[];
  stats: {
    sectionCount: number;
    groupCount: number;
    questionCount: number;
    answeredCount: number;
  };
}

const DEFAULT_DURATIONS: Record<IeltsSkillKey, number> = {
  LISTENING: 30,
  READING: 60,
  WRITING: 60,
  SPEAKING: 14,
};

const TFNG_OPTIONS = [
  { key: "TRUE", label: "TRUE" },
  { key: "FALSE", label: "FALSE" },
  { key: "NOT GIVEN", label: "NOT GIVEN" },
];

const YNNG_OPTIONS = [
  { key: "YES", label: "YES" },
  { key: "NO", label: "NO" },
  { key: "NOT GIVEN", label: "NOT GIVEN" },
];

const QUESTION_TYPE_ALIASES: Record<string, string> = {
  single_choice: "SINGLE_CHOICE",
  single: "SINGLE_CHOICE",
  mcq: "SINGLE_CHOICE",
  mc: "SINGLE_CHOICE",
  multiple_choice_single: "SINGLE_CHOICE",
  multiple_choice: "MULTIPLE_CHOICE",
  multi: "MULTIPLE_CHOICE",
  multi_select: "MULTIPLE_CHOICE",
  true_false_not_given: "TRUE_FALSE_NOT_GIVEN",
  tfng: "TRUE_FALSE_NOT_GIVEN",
  "t/f/ng": "TRUE_FALSE_NOT_GIVEN",
  true_false: "TRUE_FALSE_NOT_GIVEN",
  yes_no_not_given: "YES_NO_NOT_GIVEN",
  ynng: "YES_NO_NOT_GIVEN",
  "y/n/ng": "YES_NO_NOT_GIVEN",
  yes_no: "YES_NO_NOT_GIVEN",
  matching_headings: "MATCHING_HEADINGS",
  headings: "MATCHING_HEADINGS",
  matching_heading: "MATCHING_HEADINGS",
  matching_info: "MATCHING_INFO",
  matching_information: "MATCHING_INFO",
  matching: "MATCHING_INFO",
  matching_features: "MATCHING_INFO",
  fill_blank: "FILL_BLANK",
  fill_in_the_blank: "FILL_BLANK",
  fill: "FILL_BLANK",
  gap_fill: "FILL_BLANK",
  note_completion: "FILL_BLANK",
  form_completion: "FILL_BLANK",
  short_answer: "SHORT_ANSWER",
  short: "SHORT_ANSWER",
  sentence_completion: "SENTENCE_COMPLETION",
  sentence: "SENTENCE_COMPLETION",
  summary_completion: "SUMMARY_COMPLETION",
  summary: "SUMMARY_COMPLETION",
  table_completion: "TABLE_COMPLETION",
  table: "TABLE_COMPLETION",
  diagram_label: "DIAGRAM_LABEL",
  diagram: "DIAGRAM_LABEL",
  map_label: "DIAGRAM_LABEL",
  free_writing: "FREE_WRITING",
  writing: "FREE_WRITING",
  essay: "FREE_WRITING",
  speaking_audio: "SPEAKING_AUDIO",
  speaking: "SPEAKING_AUDIO",
};

const EDITABLE_OPTION_TYPES = new Set([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
]);

export function normalizeQuestionType(raw: string | undefined | null, skill?: IeltsSkillKey): string {
  if (raw) {
    const key = raw
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");
    if (QUESTION_TYPE_ALIASES[key]) return QUESTION_TYPE_ALIASES[key];
    // Partial keyword detection for headings like "Questions 1-5 (True / False / Not Given)"
    if (key.includes("true") && key.includes("false")) return "TRUE_FALSE_NOT_GIVEN";
    if (key.includes("yes") && key.includes("no")) return "YES_NO_NOT_GIVEN";
    if (key.includes("heading")) return "MATCHING_HEADINGS";
    if (key.includes("match")) return "MATCHING_INFO";
    if (key.includes("summary")) return "SUMMARY_COMPLETION";
    if (key.includes("sentence")) return "SENTENCE_COMPLETION";
    if (key.includes("table")) return "TABLE_COMPLETION";
    if (key.includes("diagram") || key.includes("map")) return "DIAGRAM_LABEL";
    if (key.includes("multiple")) return "MULTIPLE_CHOICE";
    if (key.includes("choice") || key.includes("mcq")) return "SINGLE_CHOICE";
    if (key.includes("fill") || key.includes("note") || key.includes("form") || key.includes("gap")) {
      return "FILL_BLANK";
    }
    if (key.includes("short")) return "SHORT_ANSWER";
    if (key.includes("writ") || key.includes("essay")) return "FREE_WRITING";
    if (key.includes("speak")) return "SPEAKING_AUDIO";
  }
  if (skill === "WRITING") return "FREE_WRITING";
  if (skill === "SPEAKING") return "SPEAKING_AUDIO";
  return "SHORT_ANSWER";
}

function normalizeSkill(raw: string | undefined | null): IeltsSkillKey | null {
  if (!raw) return null;
  const s = raw.trim().toUpperCase();
  if (s.startsWith("LISTEN")) return "LISTENING";
  if (s.startsWith("READ")) return "READING";
  if (s.startsWith("WRIT")) return "WRITING";
  if (s.startsWith("SPEAK")) return "SPEAKING";
  return null;
}

function normalizeModule(raw: string | undefined | null): IeltsModuleKey {
  if (!raw) return "ACADEMIC";
  return raw.toUpperCase().includes("GENERAL") ? "GENERAL_TRAINING" : "ACADEMIC";
}

function normalizeOptions(
  raw: unknown,
  qType: string,
): Array<{ key: string; label: string }> {
  if (qType === "TRUE_FALSE_NOT_GIVEN") return [...TFNG_OPTIONS];
  if (qType === "YES_NO_NOT_GIVEN") return [...YNNG_OPTIONS];

  const out: Array<{ key: string; label: string }> = [];
  if (Array.isArray(raw)) {
    raw.forEach((item, idx) => {
      if (typeof item === "string") {
        const m = item.trim().match(/^([A-Za-z0-9]{1,6})[\.\)\:\-]\s+(.+)$/);
        if (m) {
          out.push({ key: m[1].trim(), label: m[2].trim() });
        } else if (item.trim()) {
          out.push({ key: String.fromCharCode(65 + idx), label: item.trim() });
        }
      } else if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        const key = String(o.key ?? o.id ?? String.fromCharCode(65 + idx)).trim();
        const label = String(o.label ?? o.text ?? o.value ?? "").trim();
        if (key && label) out.push({ key, label });
      }
    });
  } else if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const label = String(v ?? "").trim();
      if (k.trim() && label) out.push({ key: k.trim(), label });
    }
  }
  return out;
}

function normalizeAcceptedAnswersText(raw: unknown): string {
  if (Array.isArray(raw)) {
    return raw
      .map((v) => String(v ?? "").trim())
      .filter(Boolean)
      .join(" | ");
  }
  if (typeof raw === "string") {
    return raw
      .split(/\s*\|\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(" | ");
  }
  return "";
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
};

function parseNumberWord(raw: string): number | null {
  const clean = raw.trim().toLowerCase();
  if (/^\d+$/.test(clean)) return Number(clean);
  return WORD_NUMBERS[clean] ?? null;
}

function extractMaxWordsFromInstruction(text: string): string {
  const m = text.match(
    /(?:no\s+more\s+than|max(?:imum)?(?:\s+of)?|write)\s+(one|two|three|four|five|\d+)\s+words?/i,
  );
  if (!m) return "";
  const n = parseNumberWord(m[1]);
  return n && n > 0 && n <= 10 ? String(n) : "";
}

function extractExplicitPartKey(
  title: string,
  skill: IeltsSkillKey,
): { key: string; partNumber: number } | null {
  const trimmed = title.trim();
  if (!trimmed) return null;
  let match: RegExpMatchArray | null = null;
  if (skill === "LISTENING") {
    match = trimmed.match(
      /(?:^|[\s\-—–:|(])(?:listening\s+)?(?:part|section|phần|phan)\s+(\d+|one|two|three|four|five|six|iv|i{1,3}|vi?)(?:[a-z]|\.\d+)?(?=$|[\s\-—–:|).,])/i,
    );
    if (match) {
      const n = parseNumberWord(match[1]);
      if (n) return { key: `part:${n}`, partNumber: n };
    }
  } else if (skill === "READING") {
    match = trimmed.match(
      /(?:^|[\s\-—–:|(])(?:reading\s+)?(?:passage|section|part|phần|phan|đoạn|doan)\s+(\d+|one|two|three|four|five|six|iv|i{1,3}|vi?)(?:[a-z]|\.\d+)?(?=$|[\s\-—–:|).,])/i,
    );
    if (match) {
      const n = parseNumberWord(match[1]);
      if (n) return { key: `passage:${n}`, partNumber: n };
    }
  } else if (skill === "WRITING") {
    match = trimmed.match(
      /(?:^|[\s\-—–:|(])(?:writing\s+)?task\s+(\d+|one|two|ii|i)(?=$|[\s\-—–:|).,])/i,
    );
    if (match) {
      const n = parseNumberWord(match[1]);
      if (n) return { key: `task:${n}`, partNumber: n };
    }
  } else if (skill === "SPEAKING") {
    match = trimmed.match(
      /(?:^|[\s\-—–:|(])(?:speaking\s+)?(?:part|phần|phan)\s+(\d+|one|two|three|i{1,3})(?=$|[\s\-—–:|).,])/i,
    );
    if (match) {
      const n = parseNumberWord(match[1]);
      if (n) return { key: `part:${n}`, partNumber: n };
    }
  }
  return null;
}

function isQuestionRangeTitle(title: string): boolean {
  const trimmed = title.trim();
  if (!trimmed) return false;
  return (
    /^(?:questions?|qs?)\s*\d+/i.test(trimmed) ||
    /^(?:multiple\s+choice|single\s+choice|matching(?:\s+\w+)?|true\s*\/?\s*false|yes\s*\/?\s*no|fill\s+in|note\s+completion|form\s+completion|table\s+completion|summary\s+completion|sentence\s+completion|diagram(?:\s+label\w*)?|map\s+label\w*|short\s+answer)\b/i.test(
      trimmed,
    )
  );
}

function formatQuestionRangePrefix(questions: IeltsBuilderQuestion[]): string | null {
  if (questions.length === 0) return null;
  const nums = questions
    .map((q) => q.questionNumber)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return null;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  return min === max ? `Question ${min}` : `Questions ${min}–${max}`;
}

function cleanMergedPartTitle(
  title: string,
  skill: IeltsSkillKey,
  partNumber: number | null,
): string {
  const cleaned = title
    .replace(
      /\s*[\-—–:|]?\s*\(?\s*(?:questions?|qs?)\s*\d+\s*(?:[\-–—]|to)\s*\d+[^)]*\)?\s*$/i,
      "",
    )
    .replace(/\s*\((?:continued|cont\.?|part\s*[a-z])\)\s*$/i, "")
    .trim();
  if (cleaned) return cleaned;
  const prefix = skill === "READING" ? "Passage" : skill === "WRITING" ? "Task" : "Part";
  return partNumber ? `${prefix} ${partNumber}` : title.trim() || `${prefix} 1`;
}

function appendUniqueInstruction(
  existing: string,
  incoming: string,
  existingQs: IeltsBuilderQuestion[],
  incomingQs: IeltsBuilderQuestion[],
): string {
  const a = existing.trim();
  const b = incoming.trim();
  if (!b) return a;
  if (!a) return b;
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ");
  if (norm(a) === norm(b) || norm(a).includes(norm(b))) return a;

  const hasRangeRef = (s: string) => /\b(?:questions?|qs?)\s*\d+/i.test(s);
  const aRange = !hasRangeRef(a) ? formatQuestionRangePrefix(existingQs) : null;
  const bRange = !hasRangeRef(b) ? formatQuestionRangePrefix(incomingQs) : null;
  const firstPart = aRange ? `${aRange}: ${a}` : a;
  const secondPart = bRange ? `${bRange}: ${b}` : b;
  return `${firstPart}\n${secondPart}`;
}

function mergeGroupIntoTarget(
  target: IeltsBuilderGroup,
  incoming: IeltsBuilderGroup,
  skill: IeltsSkillKey,
  partNumber: number | null,
): void {
  const existingQs = [...target.questions];
  target.title = cleanMergedPartTitle(target.title, skill, partNumber);

  // If incoming had its own meaningful sub-block instruction (or question-range title), keep it
  const incomingInstr =
    incoming.instructions.trim() ||
    (isQuestionRangeTitle(incoming.title) ? incoming.title.trim() : "");
  target.instructions = appendUniqueInstruction(
    target.instructions,
    incomingInstr,
    existingQs,
    incoming.questions,
  );

  // Merge passageText / Listening notes without duplicating identical reading passages
  const incPassage = incoming.passageText.trim();
  if (incPassage) {
    const normExisting = target.passageText.trim().replace(/\s+/g, " ");
    const normIncoming = incPassage.replace(/\s+/g, " ");
    if (!normExisting) {
      target.passageText = incPassage;
    } else if (normExisting !== normIncoming && !normExisting.includes(normIncoming)) {
      target.passageText = `${target.passageText.trim()}\n\n${incPassage}`;
    }
  }

  if (!target.mediaFileId && incoming.mediaFileId) {
    target.mediaFileId = incoming.mediaFileId;
    target.mediaFileName = incoming.mediaFileName;
  }
  if (!target.audioFileId && incoming.audioFileId) {
    target.audioFileId = incoming.audioFileId;
    target.audioFileName = incoming.audioFileName;
  }

  target.questions.push(...incoming.questions);
}

export function mergeIeltsGroups(
  target: IeltsBuilderGroup,
  incoming: IeltsBuilderGroup,
  skill: IeltsSkillKey,
  partNumber: number | null = null,
): IeltsBuilderGroup {
  const merged: IeltsBuilderGroup = {
    ...target,
    questions: [...target.questions],
  };
  mergeGroupIntoTarget(merged, incoming, skill, partNumber);
  return merged;
}

/**
 * Consolidates fragmented sub-groups (e.g. "Part 2 — Q11-14" + "Part 2 — Q15-20",
 * mislabeled "Section 1..7" across 40 Listening questions, or "Questions 1-5" + "Questions 6-10")
 * into unified IELTS Parts / Passages so questions belonging to the same Part stay together.
 */
export function consolidateSectionGroups(
  skill: IeltsSkillKey,
  groups: IeltsBuilderGroup[],
): IeltsBuilderGroup[] {
  if (groups.length <= 1) return groups;

  type BucketEntry = {
    group: IeltsBuilderGroup;
    partKey: string | null;
    partNumber: number | null;
    listeningBand: number | null;
  };

  const getQuestionRange = (qs: IeltsBuilderQuestion[]): { min: number; max: number } | null => {
    const nums = qs.map((q) => q.questionNumber).filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length === 0) return null;
    return { min: Math.min(...nums), max: Math.max(...nums) };
  };

  const getListeningBand = (qs: IeltsBuilderQuestion[]): number | null => {
    if (skill !== "LISTENING" || qs.length === 0) return null;
    const range = getQuestionRange(qs);
    if (!range) return null;
    return Math.ceil(range.min / 10);
  };

  // Detect standard sequential IELTS Listening numbering (e.g. Q1..30 or Q1..40 where each 10-question
  // block 1-10, 11-20, 21-30, 31-40 corresponds to Part 1, Part 2, Part 3, Part 4).
  const ranges = groups.map((g) => getQuestionRange(g.questions));
  const maxListeningQ =
    skill === "LISTENING"
      ? Math.max(0, ...ranges.map((r) => r?.max ?? 0))
      : 0;
  let isMonotonicListening = skill === "LISTENING" && maxListeningQ > 10;
  if (isMonotonicListening) {
    let prevMin = 0;
    for (const r of ranges) {
      if (!r || r.min < prevMin) {
        isMonotonicListening = false;
        break;
      }
      prevMin = r.min;
    }
  }

  // Check if groups already have clean, distinct explicit Part 1..N headers (N <= 4).
  // When every group has a unique explicit Part number <= 4 (e.g. Part 1 Q1-8, Part 2 Q9-20),
  // preserve those explicit boundaries instead of forcing 10-question band splits.
  const explicitParts = groups.map((g) => extractExplicitPartKey(g.title, skill));
  const allHaveUniqueExplicitPart =
    skill === "LISTENING" &&
    groups.length <= 4 &&
    explicitParts.every((p) => p !== null && p.partNumber <= 4) &&
    new Set(explicitParts.map((p) => p!.key)).size === groups.length;

  const result: BucketEntry[] = [];

  for (const rawGrp of groups) {
    const grp: IeltsBuilderGroup = {
      ...rawGrp,
      questions: [...rawGrp.questions],
    };
    const explicit = extractExplicitPartKey(grp.title, skill);
    const isSubBlock = !explicit && isQuestionRangeTitle(grp.title);
    const band = getListeningBand(grp.questions);

    // 0. Standard IELTS Listening (Q1..30 / Q1..40): every 10-question block (1-10, 11-20, 21-30, 31-40)
    // belongs to a single Part — even if sub-blocks were mislabeled "Part 3" / "Section 5" or given topic titles.
    if (isMonotonicListening && !allHaveUniqueExplicitPart && band !== null) {
      const bandKey = `part:${band}`;
      const existingBand = result.find((entry) => entry.listeningBand === band);
      if (existingBand) {
        mergeGroupIntoTarget(existingBand.group, grp, skill, band);
        continue;
      }
      if (isSubBlock) {
        const subTitle = grp.title.trim();
        if (!grp.instructions.trim() && subTitle) {
          grp.instructions = subTitle;
        }
        grp.title = `Part ${band}`;
      } else if (explicit && explicit.partNumber !== band) {
        // Fix misnumbered header like "Part 7 — Maple Syrup" for Q31-40 -> "Part 4 — Maple Syrup"
        grp.title = grp.title.replace(
          /((?:listening\s+)?(?:part|section|phần|phan)\s+)(?:\d+|one|two|three|four|five|six|iv|i{1,3}|vi?)(?:[a-z]|\.\d+)?/i,
          `$1${band}`,
        );
      }
      result.push({
        group: grp,
        partKey: bandKey,
        partNumber: band,
        listeningBand: band,
      });
      continue;
    }

    // 1. Same explicit Part / Passage / Task number → always merge into that Part
    if (explicit) {
      const existing = result.find((entry) => entry.partKey === explicit.key);
      if (existing) {
        mergeGroupIntoTarget(existing.group, grp, skill, explicit.partNumber);
        continue;
      }
      result.push({
        group: grp,
        partKey: explicit.key,
        partNumber: explicit.partNumber,
        listeningBand: band,
      });
      continue;
    }

    const prev = result[result.length - 1];

    // 2. Reading sub-group repeating the exact same passageText → merge into previous Passage
    if (
      skill === "READING" &&
      prev &&
      grp.passageText.trim() &&
      prev.group.passageText.trim().replace(/\s+/g, " ") ===
        grp.passageText.trim().replace(/\s+/g, " ")
    ) {
      mergeGroupIntoTarget(prev.group, grp, skill, prev.partNumber);
      continue;
    }

    // 3. Question-range / question-type sub-block without its own Part/Passage header
    if (isSubBlock) {
      if (skill === "LISTENING" && band !== null) {
        const sameBandEntry =
          prev && prev.listeningBand === band
            ? prev
            : result.find((entry) => entry.partKey === `part:${band}`);
        if (sameBandEntry) {
          mergeGroupIntoTarget(sameBandEntry.group, grp, skill, sameBandEntry.partNumber ?? band);
          continue;
        }
        const subTitle = grp.title.trim();
        if (!grp.instructions.trim() && subTitle) {
          grp.instructions = subTitle;
        }
        grp.title = `Part ${band}`;
        result.push({
          group: grp,
          partKey: `part:${band}`,
          partNumber: band,
          listeningBand: band,
        });
        continue;
      }

      if (prev && (skill !== "READING" || !grp.passageText.trim())) {
        mergeGroupIntoTarget(prev.group, grp, skill, prev.partNumber);
        continue;
      }
    }

    // 4. Listening unnamed/topic sub-group whose question numbers continue in the SAME 10-question Part
    if (skill === "LISTENING" && prev && prev.listeningBand !== null && band !== null && prev.listeningBand === band) {
      const prevMaxQ = Math.max(
        ...prev.group.questions.map((q) => q.questionNumber || 0),
      );
      const curMinQ = Math.min(
        ...grp.questions.map((q) => q.questionNumber || Infinity),
      );
      if (curMinQ > prevMaxQ) {
        mergeGroupIntoTarget(prev.group, grp, skill, prev.partNumber ?? band);
        continue;
      }
    }

    result.push({
      group: grp,
      partKey: null,
      partNumber: band,
      listeningBand: band,
    });
  }

  return result.map((entry) => entry.group);
}

function computeStats(sections: IeltsBuilderSection[]): IeltsParseResult["stats"] {
  let groupCount = 0;
  let questionCount = 0;
  let answeredCount = 0;
  for (const s of sections) {
    groupCount += s.groups.length;
    for (const g of s.groups) {
      questionCount += g.questions.length;
      for (const q of g.questions) {
        if (q.acceptedAnswersText.trim() || q.type === "FREE_WRITING" || q.type === "SPEAKING_AUDIO") {
          answeredCount += 1;
        }
      }
    }
  }
  return {
    sectionCount: sections.length,
    groupCount,
    questionCount,
    answeredCount,
  };
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

/**
 * Parses a full IELTS mock test or single-section JSON payload (including AI-generated JSON
 * wrapped in markdown code fences) into IeltsBuilderSection[] with rich validation feedback.
 */
export function parseIeltsTestJson(raw: string): IeltsParseResult {
  const emptyStats = { sectionCount: 0, groupCount: 0, questionCount: 0, answeredCount: 0 };
  const cleaned = stripJsonCodeFences(raw);
  if (!cleaned) {
    return { test: null, errors: [], warnings: [], stats: emptyStats };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return {
      test: null,
      errors: [`Invalid JSON: ${err instanceof Error ? err.message : "could not parse"}`],
      warnings: [],
      stats: emptyStats,
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  let title = "Imported IELTS Mock Test";
  let description = "";
  let moduleType: IeltsModuleKey = "ACADEMIC";
  let rawSections: unknown[] = [];

  if (Array.isArray(parsed)) {
    rawSections = parsed;
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.title === "string" && obj.title.trim()) title = obj.title.trim();
    if (typeof obj.description === "string") description = obj.description.trim();
    if (typeof obj.module === "string") moduleType = normalizeModule(obj.module);

    if (Array.isArray(obj.sections)) {
      rawSections = obj.sections;
    } else if (typeof obj.skill === "string" && Array.isArray(obj.groups)) {
      rawSections = [obj];
    } else {
      return {
        test: null,
        errors: ['JSON must contain a "sections" array (or a single section with "skill" and "groups").'],
        warnings: [],
        stats: emptyStats,
      };
    }
  } else {
    return {
      test: null,
      errors: ["JSON root must be an object or an array of sections."],
      warnings: [],
      stats: emptyStats,
    };
  }

  const sections: IeltsBuilderSection[] = [];
  const sectionBySkill = new Map<IeltsSkillKey, IeltsBuilderSection>();

  rawSections.forEach((rawSec, si) => {
    if (!rawSec || typeof rawSec !== "object") {
      errors.push(`Section ${si + 1}: must be an object.`);
      return;
    }
    const s = rawSec as Record<string, unknown>;
    const skill = normalizeSkill(typeof s.skill === "string" ? s.skill : null);
    if (!skill) {
      errors.push(`Section ${si + 1}: missing valid skill (LISTENING, READING, WRITING, or SPEAKING).`);
      return;
    }
    const existingSection = sectionBySkill.get(skill);
    if (existingSection) {
      warnings.push(`Duplicate ${skill} section (section ${si + 1}) merged into existing ${skill} section.`);
    }

    let durationMin = DEFAULT_DURATIONS[skill];
    if (typeof s.durationMin === "number" && s.durationMin > 0) {
      durationMin = Math.round(s.durationMin);
    } else if (typeof s.durationSec === "number" && s.durationSec >= 60) {
      durationMin = Math.round(s.durationSec / 60);
    }

    const rawGroups = Array.isArray(s.groups) ? s.groups : [];
    const groups: IeltsBuilderGroup[] = [];
    let runningQNum = 1;

    rawGroups.forEach((rawGrp, gi) => {
      if (!rawGrp || typeof rawGrp !== "object") return;
      const g = rawGrp as Record<string, unknown>;
      const rawQuestions = Array.isArray(g.questions) ? g.questions : [];
      const questions: IeltsBuilderQuestion[] = [];

      rawQuestions.forEach((rawQ) => {
        if (!rawQ || typeof rawQ !== "object") return;
        const q = rawQ as Record<string, unknown>;
        const qType = normalizeQuestionType(typeof q.type === "string" ? q.type : undefined, skill);
        const prompt = String(q.prompt ?? q.question ?? q.text ?? "").trim();
        if (!prompt) {
          warnings.push(`${skill} group ${gi + 1}: skipped a question with an empty prompt.`);
          return;
        }
        const options = normalizeOptions(q.options ?? q.choices, qType);
        if (EDITABLE_OPTION_TYPES.has(qType) && options.length < 2) {
          warnings.push(`${skill} Q${runningQNum}: ${qType} needs at least 2 options — check after import.`);
        }
        const qNum =
          typeof q.questionNumber === "number" && q.questionNumber > 0
            ? Math.round(q.questionNumber)
            : typeof q.number === "number" && q.number > 0
              ? Math.round(q.number)
              : runningQNum;
        runningQNum = Math.max(runningQNum + 1, qNum + 1);

        const acceptedAnswersText = normalizeAcceptedAnswersText(
          q.acceptedAnswers ?? q.answers ?? q.answer,
        );
        const maxWords =
          typeof q.maxWords === "number" && q.maxWords > 0
            ? String(Math.round(q.maxWords))
            : typeof q.maxWords === "string" && q.maxWords.trim()
              ? q.maxWords.trim()
              : "";
        const defaultPts = skill === "WRITING" || skill === "SPEAKING" ? "9" : "1";
        const points =
          typeof q.points === "number" && q.points > 0 ? String(q.points) : defaultPts;

        questions.push({
          questionNumber: qNum,
          type: qType,
          prompt,
          options,
          acceptedAnswersText,
          maxWords,
          points,
          explanation: typeof q.explanation === "string" ? q.explanation.trim() : "",
        });
      });

      if (questions.length === 0) {
        if (skill === "WRITING" || skill === "SPEAKING") {
          const fallbackPrompt =
            typeof g.passageText === "string" && g.passageText.trim()
              ? g.passageText.trim()
              : String(g.title ?? `${skill} Task ${gi + 1}`);
          questions.push({
            questionNumber: runningQNum++,
            type: skill === "WRITING" ? "FREE_WRITING" : "SPEAKING_AUDIO",
            prompt: fallbackPrompt,
            options: [],
            acceptedAnswersText: "",
            maxWords: "",
            points: "9",
            explanation: "",
          });
        } else {
          warnings.push(`${skill} group "${String(g.title ?? gi + 1)}" has no questions and was skipped.`);
          return;
        }
      }

      groups.push({
        title:
          typeof g.title === "string" && g.title.trim()
            ? g.title.trim()
            : `${skill === "READING" ? "Passage" : skill === "WRITING" ? "Task" : "Part"} ${gi + 1}`,
        instructions: typeof g.instructions === "string" ? g.instructions.trim() : "",
        passageText: typeof g.passageText === "string" ? g.passageText.trim() : "",
        mediaFileId: null,
        mediaFileName: null,
        audioFileId: null,
        audioFileName: null,
        promptMeta:
          g.promptMeta && typeof g.promptMeta === "object" && !Array.isArray(g.promptMeta)
            ? (g.promptMeta as Record<string, unknown>)
            : null,
        questions,
      });
    });

    if (existingSection) {
      existingSection.groups = consolidateSectionGroups(skill, [
        ...existingSection.groups,
        ...groups,
      ]);
      if (!existingSection.transcript && typeof s.transcript === "string" && s.transcript.trim()) {
        existingSection.transcript = s.transcript.trim();
      }
      return;
    }

    const consolidatedGroups = consolidateSectionGroups(skill, groups);
    if (consolidatedGroups.length === 0) {
      warnings.push(`${skill} section had no valid question groups.`);
      return;
    }

    const createdSection: IeltsBuilderSection = {
      skill,
      durationMin,
      audioMode:
        skill === "LISTENING" &&
        typeof s.audioMode === "string" &&
        s.audioMode.toUpperCase() === "PER_SECTION"
          ? "PER_SECTION"
          : "SINGLE",
      audioFileId: null,
      audioName: null,
      instructions: typeof s.instructions === "string" ? s.instructions.trim() : "",
      transcript: typeof s.transcript === "string" ? s.transcript.trim() : undefined,
      groups: consolidatedGroups,
    };
    sections.push(createdSection);
    sectionBySkill.set(skill, createdSection);
  });

  if (sections.length === 0) {
    return {
      test: null,
      errors: errors.length > 0 ? errors : ["No valid IELTS sections found in JSON."],
      warnings,
      stats: emptyStats,
    };
  }

  return {
    test: { title, description, module: moduleType, sections },
    errors,
    warnings,
    stats: computeStats(sections),
  };
}

/**
 * Parses an answer key block such as:
 *   1. TRUE
 *   2. FALSE
 *   3. solar panels | panels
 * or plain ordered lines ("TRUE\nFALSE\nNOT GIVEN").
 */
export function parseAnswerKeyText(raw: string): {
  byNumber: Map<number, string>;
  sequential: string[];
} {
  const byNumber = new Map<number, string>();
  const sequential: string[] = [];
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const numbered = line.match(/^(?:Q\s*)?(\d{1,3})\s*[\.\)\:\-]\s*(.+)$/i);
    if (numbered) {
      const num = Number(numbered[1]);
      const ans = normalizeAcceptedAnswersText(numbered[2]);
      if (num > 0 && ans) {
        byNumber.set(num, ans);
        sequential.push(ans);
      }
    } else {
      const ans = normalizeAcceptedAnswersText(line);
      if (ans) sequential.push(ans);
    }
  }
  return { byNumber, sequential };
}

/**
 * Parses bulk questions + optional answer key for a single IELTS question group
 * (used by the per-group "Bulk paste" dialog inside IeltsTestBuilder).
 */
export function parseBulkGroupQuestions(
  questionsRaw: string,
  answerKeyRaw: string,
  defaults: {
    defaultType: string;
    startNumber: number;
    maxWords?: string;
    points?: string;
  },
): { questions: IeltsBuilderQuestion[]; matchedAnswers: number } {
  const lines = questionsRaw.replace(/\r\n/g, "\n").split("\n");
  const { byNumber, sequential } = parseAnswerKeyText(answerKeyRaw);
  const parsedItems: Array<{
    number: number | null;
    prompt: string;
    options: Array<{ key: string; label: string }>;
    inlineAnswer: string;
  }> = [];

  let current: {
    number: number | null;
    prompt: string;
    options: Array<{ key: string; label: string }>;
    inlineAnswer: string;
  } | null = null;

  const flush = () => {
    if (current && current.prompt.trim()) {
      parsedItems.push(current);
    }
    current = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Inline answer line: "Answer: TRUE" or "Ans: B"
    const ansLine = line.match(/^(?:answer|ans|key)\s*[:\-]\s*(.+)$/i);
    if (ansLine && current) {
      current.inlineAnswer = normalizeAcceptedAnswersText(ansLine[1]);
      continue;
    }

    // Choice option line: "A. Option", "B) Option", "i. Heading"
    const optLine = line.match(/^([A-H]|x(?:ii|i)?|ix|iv|vi{0,3}|i{1,3})\s*[\.\)]\s+(.+)$/i);
    if (optLine && current) {
      const rawKey = optLine[1];
      const key = /^[a-h]$/i.test(rawKey) ? rawKey.toUpperCase() : rawKey.toLowerCase();
      current.options.push({ key, label: optLine[2].trim() });
      continue;
    }

    // Numbered question line: "1. Statement..." or "12) Statement..."
    const numLine = line.match(/^(?:Q\s*)?(\d{1,3})\s*[\.\)\:\-]\s+(.+)$/i);
    if (numLine) {
      flush();
      let prompt = numLine[2].trim();
      let inlineAnswer = "";
      const bracketAns = prompt.match(/\s*\[(?:ans(?:wer)?\s*[:=]\s*)?([^\]]+)\]\s*$/i);
      if (bracketAns && /ans(?:wer)?\s*[:=]/i.test(bracketAns[0])) {
        inlineAnswer = normalizeAcceptedAnswersText(bracketAns[1]);
        prompt = prompt.slice(0, bracketAns.index).trim();
      } else {
        const arrowAns = prompt.match(/\s*=>\s*(.+)$/);
        if (arrowAns) {
          inlineAnswer = normalizeAcceptedAnswersText(arrowAns[1]);
          prompt = prompt.slice(0, arrowAns.index).trim();
        }
      }
      current = {
        number: Number(numLine[1]),
        prompt,
        options: [],
        inlineAnswer,
      };
      continue;
    }

    // Unnumbered line: treat as a new question line
    flush();
    let prompt = line;
    let inlineAnswer = "";
    const arrowAns = prompt.match(/\s*=>\s*(.+)$/);
    if (arrowAns) {
      inlineAnswer = normalizeAcceptedAnswersText(arrowAns[1]);
      prompt = prompt.slice(0, arrowAns.index).trim();
    }
    current = {
      number: null,
      prompt,
      options: [],
      inlineAnswer,
    };
  }
  flush();

  let matchedAnswers = 0;
  const questions: IeltsBuilderQuestion[] = parsedItems.map((item, idx) => {
    const qNum = item.number ?? defaults.startNumber + idx;
    const effectiveType =
      item.options.length >= 2 && !EDITABLE_OPTION_TYPES.has(defaults.defaultType)
        ? "SINGLE_CHOICE"
        : defaults.defaultType;

    const options =
      effectiveType === "TRUE_FALSE_NOT_GIVEN"
        ? [...TFNG_OPTIONS]
        : effectiveType === "YES_NO_NOT_GIVEN"
          ? [...YNNG_OPTIONS]
          : EDITABLE_OPTION_TYPES.has(effectiveType)
            ? item.options.length >= 2
              ? item.options
              : [
                  { key: "A", label: "" },
                  { key: "B", label: "" },
                  { key: "C", label: "" },
                  { key: "D", label: "" },
                ]
            : [];

    let answer = item.inlineAnswer;
    if (!answer) {
      if (item.number != null && byNumber.has(item.number)) {
        answer = byNumber.get(item.number)!;
      } else if (byNumber.has(qNum)) {
        answer = byNumber.get(qNum)!;
      } else if (byNumber.size === 0 && sequential[idx]) {
        answer = sequential[idx];
      }
    }
    if (answer) matchedAnswers += 1;

    return {
      questionNumber: qNum,
      type: effectiveType,
      prompt: item.prompt,
      options,
      acceptedAnswersText: answer,
      maxWords: defaults.maxWords ?? "",
      points: defaults.points ?? "1",
      explanation: "",
    };
  });

  return { questions, matchedAnswers };
}

/**
 * Smart Plain-Text / Markdown IELTS parser.
 * Supports:
 * - Optional metadata header (`Title:`, `Module:`, `Description:`)
 * - Skill headers (`# Listening`, `# Reading (60m)`, `# Writing`, `# Speaking`)
 * - Group / passage headers (`## Passage 1`, `## Part 1`, `## Writing Task 1`)
 * - Question-block headers (`### Questions 1-5 (TFNG)`, `### Questions 6-10 (FILL_BLANK, max 2 words)`)
 * - Passage paragraphs, numbered questions, A/B/C/D options, inline `Answer:` / `=>`, and `Answers:` blocks
 */
export function parseIeltsTestText(raw: string): IeltsParseResult {
  const emptyStats = { sectionCount: 0, groupCount: 0, questionCount: 0, answeredCount: 0 };
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return { test: null, errors: [], warnings: [], stats: emptyStats };
  }

  const lines = normalized.split("\n");
  let title = "Imported IELTS Mock Test";
  let description = "";
  let moduleType: IeltsModuleKey = "ACADEMIC";

  const sections: IeltsBuilderSection[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  let activeSection: IeltsBuilderSection | null = null;
  let activeGroup: IeltsBuilderGroup | null = null;
  let activeType: string | null = null;
  let activeMaxWords = "";
  let currentQuestion: IeltsBuilderQuestion | null = null;
  const getActiveSkill = (): IeltsSkillKey | undefined => activeSection?.skill;
  let mode: "header" | "passage" | "questions" | "answers" | "transcript" = "header";
  let passageLines: string[] = [];
  let transcriptLines: string[] = [];
  let answerLines: string[] = [];
  let answerScope: "section" | "global" = "section";

  const flushQuestion = () => {
    if (currentQuestion && activeGroup) {
      if (
        currentQuestion.options.length >= 2 &&
        !EDITABLE_OPTION_TYPES.has(currentQuestion.type) &&
        currentQuestion.type !== "TRUE_FALSE_NOT_GIVEN" &&
        currentQuestion.type !== "YES_NO_NOT_GIVEN"
      ) {
        currentQuestion.type = "SINGLE_CHOICE";
      }
      activeGroup.questions.push(currentQuestion);
    }
    currentQuestion = null;
  };

  const flushPassage = () => {
    if (activeGroup && passageLines.length > 0) {
      const text = passageLines.join("\n").trim();
      if (text) {
        activeGroup.passageText = activeGroup.passageText
          ? `${activeGroup.passageText}\n\n${text}`
          : text;
      }
    }
    passageLines = [];
  };

  const flushTranscript = () => {
    if (activeSection && transcriptLines.length > 0) {
      const text = transcriptLines.join("\n").trim();
      if (text) {
        activeSection.transcript = activeSection.transcript
          ? `${activeSection.transcript}\n\n${text}`
          : text;
      }
    }
    transcriptLines = [];
  };

  const applyAnswerLines = (targetSections: IeltsBuilderSection[]) => {
    if (answerLines.length === 0) return;
    // Support optional per-skill headings inside a global Answers block (e.g. "Listening:" / "Reading:")
    const skillBuckets = new Map<IeltsSkillKey | "DEFAULT", string[]>();
    let curBucket: IeltsSkillKey | "DEFAULT" = "DEFAULT";
    for (const line of answerLines) {
      const skillHeading = line.match(
        /^(?:##?\s*)?(listening|reading|writing|speaking)\s*(?:answers?|key)?\s*:?\s*$/i,
      );
      if (skillHeading) {
        const sk = normalizeSkill(skillHeading[1]);
        if (sk) {
          curBucket = sk;
          continue;
        }
      }
      const list = skillBuckets.get(curBucket) ?? [];
      list.push(line);
      skillBuckets.set(curBucket, list);
    }

    const applyToSection = (sec: IeltsBuilderSection, linesForSec: string[]) => {
      if (linesForSec.length === 0) return;
      const { byNumber, sequential } = parseAnswerKeyText(linesForSec.join("\n"));
      const allQs = sec.groups.flatMap((g) => g.questions);
      let seqIdx = 0;
      for (const q of allQs) {
        if (q.acceptedAnswersText.trim()) continue;
        if (byNumber.has(q.questionNumber)) {
          q.acceptedAnswersText = byNumber.get(q.questionNumber)!;
        } else if (byNumber.size === 0 && sequential[seqIdx]) {
          q.acceptedAnswersText = sequential[seqIdx];
        }
        seqIdx++;
      }
    };

    const hasSkillSpecificBuckets = [...skillBuckets.keys()].some((k) => k !== "DEFAULT");
    if (hasSkillSpecificBuckets) {
      for (const sec of targetSections) {
        applyToSection(sec, skillBuckets.get(sec.skill) ?? []);
      }
    } else {
      const defaultLines = skillBuckets.get("DEFAULT") ?? [];
      // If multiple sections are targeted without per-skill headers, only fill the LAST section
      // that still has unanswered objective questions so Listening Q1-40 never overwrites Reading Q1-40.
      const unansweredSections = targetSections.filter((sec) =>
        sec.groups.some((g) =>
          g.questions.some(
            (q) =>
              !q.acceptedAnswersText.trim() &&
              q.type !== "FREE_WRITING" &&
              q.type !== "SPEAKING_AUDIO",
          ),
        ),
      );
      const target =
        unansweredSections.length > 0
          ? unansweredSections[unansweredSections.length - 1]
          : targetSections[targetSections.length - 1];
      if (target) applyToSection(target, defaultLines);
    }
    answerLines = [];
  };

  const ensureSection = (skill: IeltsSkillKey = "READING", durationOverride?: number) => {
    const existing = sections.find((s) => s.skill === skill);
    if (existing) {
      activeSection = existing;
      if (durationOverride && durationOverride > 0) activeSection.durationMin = durationOverride;
      return activeSection;
    }
    const created: IeltsBuilderSection = {
      skill,
      durationMin: durationOverride && durationOverride > 0 ? durationOverride : DEFAULT_DURATIONS[skill],
      audioMode: "SINGLE",
      audioFileId: null,
      audioName: null,
      instructions: "",
      groups: [],
    };
    sections.push(created);
    activeSection = created;
    return created;
  };

  const startGroup = (groupTitle: string) => {
    flushQuestion();
    flushPassage();
    if (!activeSection) ensureSection("READING");
    const grp: IeltsBuilderGroup = {
      title: groupTitle.trim() || `${activeSection!.skill === "READING" ? "Passage" : "Part"} ${activeSection!.groups.length + 1}`,
      instructions: "",
      passageText: "",
      mediaFileId: null,
      mediaFileName: null,
      audioFileId: null,
      audioFileName: null,
      promptMeta: null,
      questions: [],
    };
    activeSection!.groups.push(grp);
    activeGroup = grp;
    activeType = null;
    activeMaxWords = "";
    mode = "passage";
    return grp;
  };

  const applyQuestionBlockHeader = (heading: string) => {
    flushQuestion();
    flushPassage();
    if (!activeGroup) startGroup("Part 1");
    const paren = heading.match(/\(([^)]+)\)/);
    if (paren) {
      const meta = paren[1];
      const maxM = meta.match(/max\s*(\d+)/i);
      activeMaxWords = maxM ? maxM[1] : extractMaxWordsFromInstruction(meta);
      const typeStr = meta.replace(/,?\s*max\s*\d+\s*words?/i, "").trim();
      activeType = typeStr ? normalizeQuestionType(typeStr, getActiveSkill()) : null;
    } else {
      const inferredMax = extractMaxWordsFromInstruction(heading);
      if (inferredMax) activeMaxWords = inferredMax;
      const inferredType = normalizeQuestionType(heading, getActiveSkill());
      if (inferredType !== "SHORT_ANSWER" || /short/i.test(heading)) {
        activeType = inferredType;
      }
    }
    const cleanHeading = heading.replace(/\([^)]*\)/g, "").trim();
    if (cleanHeading) {
      if (!activeGroup!.instructions) {
        activeGroup!.instructions = cleanHeading;
      } else if (
        !activeGroup!.instructions.toLowerCase().includes(cleanHeading.toLowerCase())
      ) {
        activeGroup!.instructions = `${activeGroup!.instructions}\n${cleanHeading}`;
      }
    }
    mode = "questions";
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    // Top-level document metadata before any section/group
    if (!activeSection && !activeGroup) {
      const titleMatch = trimmed.match(/^title\s*:\s*(.+)$/i);
      if (titleMatch) {
        title = titleMatch[1].trim();
        continue;
      }
      const modMatch = trimmed.match(/^module\s*:\s*(.+)$/i);
      if (modMatch) {
        moduleType = normalizeModule(modMatch[1]);
        continue;
      }
      const descMatch = trimmed.match(/^description\s*:\s*(.+)$/i);
      if (descMatch) {
        description = descMatch[1].trim();
        continue;
      }
    }

    // H1 Section Header: "# Reading", "# Listening (30m)", "# Writing", "# Speaking"
    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1) {
      const heading = h1[1].trim();
      if (/^(?:answers?|answer\s+key)\b/i.test(heading)) {
        flushQuestion();
        flushPassage();
        flushTranscript();
        mode = "answers";
        answerScope = "global";
        continue;
      }
      const skill = normalizeSkill(heading.replace(/\(.*?\)/g, "").trim());
      if (skill) {
        flushQuestion();
        flushPassage();
        flushTranscript();
        if (activeSection) applyAnswerLines([activeSection]);
        const durMatch = heading.match(/(\d{1,3})\s*(?:m|min|mins|minutes?)/i);
        ensureSection(skill, durMatch ? Number(durMatch[1]) : undefined);
        activeGroup = null;
        activeType = null;
        activeMaxWords = "";
        mode = "header";
        continue;
      }
    }

    // Plain standalone uppercase skill header (e.g. "LISTENING", "READING (60m)")
    if (
      mode !== "answers" &&
      mode !== "transcript" &&
      /^(?:IELTS\s+)?(?:LISTENING|READING|WRITING|SPEAKING)(?:\s*\(\d+\s*(?:m|min|mins|minutes?)\))?$/i.test(
        trimmed,
      ) &&
      trimmed === trimmed.toUpperCase()
    ) {
      const skill = normalizeSkill(
        trimmed.replace(/^IELTS\s+/i, "").replace(/\(.*?\)/g, "").trim(),
      );
      if (skill) {
        flushQuestion();
        flushPassage();
        flushTranscript();
        if (activeSection) applyAnswerLines([activeSection]);
        const durMatch = trimmed.match(/(\d{1,3})\s*(?:m|min|mins|minutes?)/i);
        ensureSection(skill, durMatch ? Number(durMatch[1]) : undefined);
        activeGroup = null;
        activeType = null;
        activeMaxWords = "";
        mode = "header";
        continue;
      }
    }

    // H2 Group / Passage / Answers / Transcript header
    const h2 = trimmed.match(/^##\s+(.+)$/);
    if (h2) {
      const heading = h2[1].trim();
      if (/^(?:answers?|answer\s+key)\b/i.test(heading)) {
        flushQuestion();
        flushPassage();
        flushTranscript();
        mode = "answers";
        answerScope = activeSection ? "section" : "global";
        continue;
      }
      if (/^transcript\b/i.test(heading)) {
        flushQuestion();
        flushPassage();
        if (!activeSection) ensureSection("LISTENING");
        mode = "transcript";
        continue;
      }
      // If H2 is actually a question sub-block ("## Questions 15-20") inside an active Part, keep it in the same Part!
      const curSkill = getActiveSkill() ?? "READING";
      const explicitPart = extractExplicitPartKey(heading, curSkill);
      if (!explicitPart && isQuestionRangeTitle(heading) && activeGroup) {
        applyQuestionBlockHeader(heading);
        continue;
      }
      if (activeSection) applyAnswerLines([activeSection]);
      flushTranscript();
      startGroup(heading);
      continue;
    }

    // Plain-text Part / Section / Passage / Task header without markdown "##"
    if (
      mode !== "answers" &&
      mode !== "transcript" &&
      trimmed.length <= 100 &&
      /^(?:(?:PART|SECTION)\s+(?:\d+|ONE|TWO|THREE|FOUR)|(?:READING\s+)?PASSAGE\s+\d+|WRITING\s+TASK\s+\d+|SPEAKING\s+PART\s+\d+)(?:\s*[:\-—–]\s*.+)?$/i.test(
        trimmed,
      )
    ) {
      if (!activeSection) {
        if (/^writing\s+task/i.test(trimmed)) ensureSection("WRITING");
        else if (/^speaking\s+part/i.test(trimmed)) ensureSection("SPEAKING");
        else if (/passage/i.test(trimmed)) ensureSection("READING");
        else ensureSection("LISTENING");
      }
      if (activeSection) applyAnswerLines([activeSection]);
      flushTranscript();
      startGroup(trimmed);
      continue;
    }

    // H3 Question block header: "### Questions 1-6 (TFNG)" or "### Questions 7-10 (FILL_BLANK, max 2 words)"
    const h3 = trimmed.match(/^###\s+(.+)$/);
    if (h3) {
      const heading = h3[1].trim();
      if (/^(?:answers?|answer\s+key)\b/i.test(heading)) {
        flushQuestion();
        flushPassage();
        mode = "answers";
        answerScope = activeSection ? "section" : "global";
        continue;
      }
      applyQuestionBlockHeader(heading);
      continue;
    }

    // Plain-text question block header without markdown "###": e.g. "Questions 11-14" or "Questions 15–20 (Matching)"
    if (
      mode !== "answers" &&
      mode !== "transcript" &&
      trimmed.length <= 140 &&
      /^Questions?\s+\d+\s*(?:[-–—]|to)\s*\d+(?:\s*[:.\-—–(].*)?$/i.test(trimmed)
    ) {
      applyQuestionBlockHeader(trimmed);
      continue;
    }

    // Plain keyword line: "Answers:" / "Answer Key:" / "Transcript:"
    if (/^(?:answers?|answer\s+key)\s*:?\s*$/i.test(trimmed)) {
      flushQuestion();
      flushPassage();
      flushTranscript();
      mode = "answers";
      answerScope = activeSection ? "section" : "global";
      continue;
    }
    if (/^transcript\s*:\s*$/i.test(trimmed)) {
      flushQuestion();
      flushPassage();
      if (!activeSection) ensureSection("LISTENING");
      mode = "transcript";
      continue;
    }

    // Collect answer key lines
    if (mode === "answers") {
      if (trimmed) answerLines.push(trimmed);
      continue;
    }

    // Collect transcript lines
    if (mode === "transcript") {
      transcriptLines.push(rawLine);
      continue;
    }

    // Group metadata directives
    const instrMatch = trimmed.match(/^instructions?\s*:\s*(.+)$/i);
    if (instrMatch) {
      if (!activeGroup) startGroup("Part 1");
      const instrVal = instrMatch[1].trim();
      const inferredMax = extractMaxWordsFromInstruction(instrVal);
      if (inferredMax) activeMaxWords = inferredMax;
      if (!activeGroup!.instructions) {
        activeGroup!.instructions = instrVal;
      } else if (!activeGroup!.instructions.toLowerCase().includes(instrVal.toLowerCase())) {
        activeGroup!.instructions = `${activeGroup!.instructions}\n${instrVal}`;
      }
      continue;
    }
    const typeMatch = trimmed.match(/^type\s*:\s*(.+)$/i);
    if (typeMatch) {
      if (!activeGroup) startGroup("Part 1");
      activeType = normalizeQuestionType(typeMatch[1], getActiveSkill());
      mode = "questions";
      continue;
    }
    const maxWMatch = trimmed.match(/^max\s*words?\s*:\s*(\d+)/i);
    if (maxWMatch) {
      activeMaxWords = maxWMatch[1];
      continue;
    }
    const passageStart = trimmed.match(/^(?:passage|prompt)\s*:\s*(.*)$/i);
    if (passageStart) {
      flushQuestion();
      if (!activeGroup) startGroup("Passage 1");
      mode = "passage";
      if (passageStart[1].trim()) passageLines.push(passageStart[1].trim());
      continue;
    }

    // Inline answer right after a question
    const ansInline = trimmed.match(/^(?:answer|ans|key)\s*:\s*(.+)$/i);
    if (ansInline && currentQuestion) {
      currentQuestion.acceptedAnswersText = normalizeAcceptedAnswersText(ansInline[1]);
      continue;
    }

    // Choice option line right after a question
    const optMatch = trimmed.match(/^([A-H]|ix|iv|v?i{1,3})\s*[\.\)]\s+(.+)$/i);
    if (optMatch && currentQuestion) {
      const rawKey = optMatch[1];
      const key = /^[a-h]$/i.test(rawKey) ? rawKey.toUpperCase() : rawKey.toLowerCase();
      currentQuestion.options.push({ key, label: optMatch[2].trim() });
      continue;
    }

    // Numbered question line: "1. Question text..."
    const qMatch = trimmed.match(/^(?:Q\s*)?(\d{1,3})\s*[\.\)]\s+(.+)$/i);
    if (qMatch) {
      flushQuestion();
      flushPassage();
      if (!activeGroup) startGroup("Part 1");
      mode = "questions";

      let prompt = qMatch[2].trim();
      let inlineAnswer = "";
      const arrowAns = prompt.match(/\s*=>\s*(.+)$/);
      if (arrowAns) {
        inlineAnswer = normalizeAcceptedAnswersText(arrowAns[1]);
        prompt = prompt.slice(0, arrowAns.index).trim();
      } else {
        const bracketAns = prompt.match(/\s*\[(?:ans(?:wer)?\s*[:=]\s*)([^\]]+)\]\s*$/i);
        if (bracketAns) {
          inlineAnswer = normalizeAcceptedAnswersText(bracketAns[1]);
          prompt = prompt.slice(0, bracketAns.index).trim();
        }
      }

      const curSkill = getActiveSkill();
      const inferredType =
        activeType ??
        (curSkill === "WRITING"
          ? "FREE_WRITING"
          : curSkill === "SPEAKING"
            ? "SPEAKING_AUDIO"
            : /_{3,}/.test(prompt)
              ? "FILL_BLANK"
              : "SHORT_ANSWER");

      currentQuestion = {
        questionNumber: Number(qMatch[1]),
        type: inferredType,
        prompt,
        options:
          inferredType === "TRUE_FALSE_NOT_GIVEN"
            ? [...TFNG_OPTIONS]
            : inferredType === "YES_NO_NOT_GIVEN"
              ? [...YNNG_OPTIONS]
              : [],
        acceptedAnswersText: inlineAnswer,
        maxWords: activeMaxWords,
        points: curSkill === "WRITING" || curSkill === "SPEAKING" ? "9" : "1",
        explanation: "",
      };
      continue;
    }

    // Otherwise accumulate passage text (or prompt text for Writing/Speaking tasks)
    if (!trimmed) {
      if (mode === "passage" && passageLines.length > 0) passageLines.push("");
      continue;
    }
    if (!activeGroup) startGroup("Passage 1");
    if (mode === "passage" || mode === "header") {
      mode = "passage";
      passageLines.push(trimmed);
    } else if (currentQuestion) {
      // Continuation line of a multi-line question prompt
      currentQuestion.prompt = `${currentQuestion.prompt} ${trimmed}`;
    }
  }

  flushQuestion();
  flushPassage();
  flushTranscript();
  if (answerLines.length > 0) {
    applyAnswerLines(answerScope === "global" || !activeSection ? sections : [activeSection]);
  }

  // Ensure Writing / Speaking groups with only passage/prompt text get their task question automatically
  for (const s of sections) {
    let qNum = 1;
    for (const g of s.groups) {
      if (g.questions.length === 0 && (s.skill === "WRITING" || s.skill === "SPEAKING")) {
        g.questions.push({
          questionNumber: qNum++,
          type: s.skill === "WRITING" ? "FREE_WRITING" : "SPEAKING_AUDIO",
          prompt: g.passageText || g.title,
          options: [],
          acceptedAnswersText: "",
          maxWords: "",
          points: "9",
          explanation: "",
        });
      } else {
        qNum += g.questions.length;
      }
    }
    s.groups = consolidateSectionGroups(
      s.skill,
      s.groups.filter((g) => g.questions.length > 0),
    );
  }

  const validSections = sections.filter((s) => s.groups.length > 0);
  if (validSections.length === 0) {
    return {
      test: null,
      errors: [
        "No questions were detected. Use numbered lines (1. ...) under # Reading / # Listening / # Writing / # Speaking.",
      ],
      warnings,
      stats: emptyStats,
    };
  }

  return {
    test: { title, description, module: moduleType, sections: validSections },
    errors,
    warnings,
    stats: computeStats(validSections),
  };
}

/**
 * Converts ImportedIeltsTest into the exact POST /api/ielts/tests API payload.
 */
export function buildIeltsApiPayload(
  test: ImportedIeltsTest,
  status: "DRAFT" | "PUBLISHED" = "PUBLISHED",
) {
  return {
    title: test.title,
    description: test.description,
    module: test.module,
    status,
    sections: test.sections.map((s) => ({
      skill: s.skill,
      durationSec: Math.max(60, s.durationMin * 60),
      audioMode: s.skill === "LISTENING" ? (s.audioMode ?? "SINGLE") : "SINGLE",
      audioFileId:
        s.skill === "LISTENING" && s.audioMode === "PER_SECTION"
          ? null
          : (s.audioFileId ?? null),
      instructions: s.instructions,
      transcript: s.skill === "LISTENING" ? s.transcript?.trim() || null : null,
      groups: s.groups.map((g) => ({
        title: g.title,
        instructions: g.instructions,
        passageText: g.passageText.trim() || null,
        mediaFileId: g.mediaFileId ?? null,
        audioFileId:
          s.skill === "LISTENING" && s.audioMode === "PER_SECTION"
            ? (g.audioFileId ?? null)
            : null,
        promptMeta: g.promptMeta,
        questions: g.questions.map((q, qi) => ({
          questionNumber: q.questionNumber || qi + 1,
          type: q.type,
          prompt: q.prompt || "Question",
          options:
            q.type === "TRUE_FALSE_NOT_GIVEN"
              ? [...TFNG_OPTIONS]
              : q.type === "YES_NO_NOT_GIVEN"
                ? [...YNNG_OPTIONS]
                : EDITABLE_OPTION_TYPES.has(q.type)
                  ? q.options
                      .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
                      .filter((o) => o.key && o.label)
                  : [],
          acceptedAnswers: q.acceptedAnswersText
            .split("|")
            .map((a) => a.trim())
            .filter(Boolean),
          maxWords: q.maxWords ? Number(q.maxWords) : null,
          points:
            Number(q.points) || (s.skill === "WRITING" || s.skill === "SPEAKING" ? 9 : 1),
          explanation: q.explanation.trim() || null,
        })),
      })),
    })),
  };
}

export const IELTS_AI_CONVERSION_PROMPT = `Convert the IELTS mock test material I paste below into a single valid JSON object matching this exact schema (output JSON only, no commentary):

{
  "title": "Test Title",
  "description": "Short summary of the mock test",
  "module": "ACADEMIC",
  "sections": [
    {
      "skill": "LISTENING",
      "durationMin": 30,
      "instructions": "",
      "transcript": "Optional listening transcript",
      "groups": [
        {
          "title": "Part 1",
          "instructions": "Write NO MORE THAN TWO WORDS AND/OR A NUMBER.",
          "passageText": "",
          "questions": [
            {
              "questionNumber": 1,
              "type": "FILL_BLANK",
              "prompt": "Customer surname: ______",
              "acceptedAnswers": ["Harrison"],
              "maxWords": 2,
              "points": 1
            }
          ]
        }
      ]
    },
    {
      "skill": "READING",
      "durationMin": 60,
      "groups": [
        {
          "title": "Passage 1 — Title",
          "instructions": "Questions 1–5",
          "passageText": "Full passage paragraphs separated by blank lines...",
          "questions": [
            {
              "questionNumber": 1,
              "type": "TRUE_FALSE_NOT_GIVEN",
              "prompt": "Statement text...",
              "acceptedAnswers": ["TRUE"],
              "points": 1
            },
            {
              "questionNumber": 2,
              "type": "SINGLE_CHOICE",
              "prompt": "Question text...",
              "options": [
                { "key": "A", "label": "Option A" },
                { "key": "B", "label": "Option B" },
                { "key": "C", "label": "Option C" },
                { "key": "D", "label": "Option D" }
              ],
              "acceptedAnswers": ["B"],
              "points": 1
            }
          ]
        }
      ]
    },
    {
      "skill": "WRITING",
      "durationMin": 60,
      "groups": [
        {
          "title": "Writing Task 1",
          "instructions": "Write at least 150 words.",
          "passageText": "Task 1 prompt...",
          "promptMeta": { "minWords": 150, "recommendedMinutes": 20 },
          "questions": [
            { "questionNumber": 1, "type": "FREE_WRITING", "prompt": "Write your Task 1 report.", "points": 9 }
          ]
        }
      ]
    },
    {
      "skill": "SPEAKING",
      "durationMin": 14,
      "groups": [
        {
          "title": "Speaking Part 2 — Cue Card",
          "instructions": "1 minute prep, 2 minutes talk.",
          "passageText": "Describe a...",
          "promptMeta": { "part": 2, "prepSec": 60, "talkSec": 120 },
          "questions": [
            { "questionNumber": 1, "type": "SPEAKING_AUDIO", "prompt": "Record your response.", "points": 9 }
          ]
        }
      ]
    }
  ]
}

Allowed question "type" values:
SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE_NOT_GIVEN, YES_NO_NOT_GIVEN, MATCHING_HEADINGS, MATCHING_INFO, FILL_BLANK, SHORT_ANSWER, SENTENCE_COMPLETION, SUMMARY_COMPLETION, TABLE_COMPLETION, DIAGRAM_LABEL, FREE_WRITING, SPEAKING_AUDIO.

Important structure rules:
1. Only include the skills present in my material (e.g., if I paste a Listening-only test, output only the LISTENING section).
2. Keep ONE group per Part (Listening Part 1, Part 2, Part 3, etc.) and ONE group per Passage (Reading Passage 1, Passage 2, Passage 3). NEVER split a single Part or Passage into multiple groups when the question type changes — put ALL questions belonging to that Part/Passage inside that single group's "questions" array, and summarize any sub-range instructions in "instructions".
3. For Listening, put student-visible notes/forms/tables in the group's "passageText" and put the spoken audio script (if provided) only in the section's "transcript".
4. Preserve exact question numbers, put all acceptable answer variants in "acceptedAnswers", and optionally include "explanation" per question.

Here is the test material:
`;

export const SAMPLE_IELTS_TEXT = `Title: Academic Practice Test — Urban Sustainability
Module: Academic
Description: Sample 4-skill mock test imported from plain text.

# Listening (30m)
## Part 1 — Community Library Membership
Instructions: Write NO MORE THAN TWO WORDS AND/OR A NUMBER.
### Questions 1-3 (FILL_BLANK, max 2 words)
1. Applicant's surname: ______
2. Preferred branch: ______ Library
3. Annual fee for students: £______

Answers:
1. Fletcher
2. Riverside
3. 15 | fifteen

# Reading (60m)
## Passage 1 — Urban Tree Canopies
Cities around the world are investing in urban forestry to lower summer street temperatures. Research in Melbourne found that streets with at least 30 percent tree cover were up to four degrees cooler than exposed avenues during heatwaves.

In addition to shade, mature trees absorb stormwater through their root systems, reducing the strain on underground drainage pipes during sudden downpours.

### Questions 1-3 (TFNG)
1. Melbourne's research showed shaded streets can be up to four degrees cooler in heatwaves.
2. Urban trees increase the load on underground drainage systems.
3. Melbourne plans to plant two million oak trees by 2035.

### Questions 4-4 (SINGLE_CHOICE)
4. What is the main benefit of tree roots mentioned in the second paragraph?
A. Preventing road cracks
B. Absorbing stormwater runoff
C. Providing wildlife habitats
D. Filtering traffic noise

Answers:
1. TRUE
2. FALSE
3. NOT GIVEN
4. B

# Writing (60m)
## Writing Task 1
Instructions: Write at least 150 words.
The chart shows changes in renewable energy investment across four countries between 2015 and 2025. Summarise the information by selecting and reporting the main features.

## Writing Task 2
Instructions: Write at least 250 words.
Some people argue that cities should prioritize public parks over new housing developments. To what extent do you agree or disagree?

# Speaking (14m)
## Speaking Part 2 — Cue Card
Instructions: 1 minute preparation, 2 minutes talk.
Describe a public park or green space in your city that you enjoy visiting.
`;

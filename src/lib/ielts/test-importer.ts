import { parseCanonicalAcceptedAnswers } from "@/lib/importers/accepted-answers";
import {
  OPTIONAL_WORD_BANK_TYPES,
  REQUIRED_OPTION_TYPES,
  hasEditableOptionBank,
} from "./question-interaction";
import {
  getQuestionMarkSpan,
  getQuestionNumberSpan,
  mergeSplitMultipleChoiceList,
} from "./question-numbering";
import type {
  IeltsBuilderGroup,
  IeltsBuilderQuestion,
  IeltsBuilderSection,
  IeltsModuleKey,
  IeltsSkillKey,
} from "./builder-types";

export type {
  IeltsBuilderGroup,
  IeltsBuilderQuestion,
  IeltsBuilderSection,
  IeltsModuleKey,
  IeltsSkillKey,
  ListeningAudioMode,
} from "./builder-types";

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
  matching_sentence_endings: "MATCHING_INFO",
  sentence_endings: "MATCHING_INFO",
  classification: "MATCHING_INFO",
  matching_opinions: "MATCHING_INFO",
  matching_people: "MATCHING_INFO",
  matching_researchers: "MATCHING_INFO",
  matching_statements: "MATCHING_INFO",
  matching_names: "MATCHING_INFO",
  matching_comments: "MATCHING_INFO",
  matching_list: "MATCHING_INFO",
  pick_from_a_list: "MATCHING_INFO",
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
  summary_word_bank: "SUMMARY_COMPLETION",
  summary_with_word_bank: "SUMMARY_COMPLETION",
  word_bank: "SUMMARY_COMPLETION",
  table_completion: "TABLE_COMPLETION",
  table: "TABLE_COMPLETION",
  flowchart_completion: "TABLE_COMPLETION",
  flow_chart_completion: "TABLE_COMPLETION",
  flow_chart: "TABLE_COMPLETION",
  diagram_label: "DIAGRAM_LABEL",
  diagram_labeling: "DIAGRAM_LABEL",
  diagram_labelling: "DIAGRAM_LABEL",
  diagram: "DIAGRAM_LABEL",
  map_label: "DIAGRAM_LABEL",
  map_labeling: "DIAGRAM_LABEL",
  map_labelling: "DIAGRAM_LABEL",
  plan_label: "DIAGRAM_LABEL",
  plan_labeling: "DIAGRAM_LABEL",
  plan_labelling: "DIAGRAM_LABEL",
  free_writing: "FREE_WRITING",
  writing: "FREE_WRITING",
  essay: "FREE_WRITING",
  speaking_audio: "SPEAKING_AUDIO",
  speaking: "SPEAKING_AUDIO",
};

const EDITABLE_OPTION_TYPES = REQUIRED_OPTION_TYPES;

const OPTION_LINE_RE =
  /^([A-P]|x(?:v|iv|i{0,3})|ix|iv|vi{0,3}|i{1,3})\s*[\.\)\:]\s+(.+)$/;

const OPTION_BANK_HEADER_RE =
  /^(?:list\s+of\s+(?:headings|options|features|researchers|people|words|phrases|descriptions|comments|opinions|reasons|places|locations|buildings|events|stages|categories)|word\s+bank|options|headings|comments|opinions|box)\s*:?\s*$/i;

const ROMAN_BANK_KEYS = [
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
  "xi",
  "xii",
  "xiii",
  "xiv",
  "xv",
] as const;

/**
 * Parses a multi-line option bank (e.g. `A. Too heavy`, `i. Heading`, `A - Label`, or
 * plain one-option-per-line text) into `{ key, label }[]` with unique keys.
 */
export function parseOptionBankText(
  raw: string,
  type?: string,
): Array<{ key: string; label: string }> {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const out: Array<{ key: string; label: string }> = [];
  const seenKeys = new Set<string>();
  const useRomanDefault = type === "MATCHING_HEADINGS";

  const nextAutoKey = (): string => {
    if (useRomanDefault) {
      for (const r of ROMAN_BANK_KEYS) {
        if (!seenKeys.has(r)) return r;
      }
    }
    for (let i = 0; i < 26; i++) {
      const ch = String.fromCharCode(65 + i);
      if (!seenKeys.has(ch.toLowerCase())) return ch;
    }
    let n = 1;
    while (seenKeys.has(String(n))) n++;
    return String(n);
  };

  for (const line of lines) {
    if (out.length === 0 && OPTION_BANK_HEADER_RE.test(line)) continue;
    let key = "";
    let label = "";

    const prefixed = line.match(OPTION_LINE_RE);
    if (prefixed) {
      const rawKey = prefixed[1];
      key = /^[A-P]$/.test(rawKey) ? rawKey.toUpperCase() : rawKey.toLowerCase();
      label = prefixed[2].trim();
    } else {
      const hyphenPrefixed = line.match(
        /^([A-P]|x(?:v|iv|i{0,3})|ix|iv|vi{0,3}|i{1,3})\s+[-–—]\s+(.+)$/,
      );
      if (hyphenPrefixed) {
        const rawKey = hyphenPrefixed[1];
        key = /^[A-P]$/.test(rawKey) ? rawKey.toUpperCase() : rawKey.toLowerCase();
        label = hyphenPrefixed[2].trim();
      } else {
        key = nextAutoKey();
        label = line;
      }
    }

    if (!key || !label) continue;
    const norm = key.toLowerCase();
    if (seenKeys.has(norm)) continue;
    seenKeys.add(norm);
    out.push({ key, label });
  }

  return out;
}

function humanSkillLabel(skill: IeltsSkillKey, locale: "en" | "vi"): string {
  if (locale === "vi") {
    switch (skill) {
      case "LISTENING":
        return "Nghe";
      case "READING":
        return "Đọc";
      case "WRITING":
        return "Viết";
      case "SPEAKING":
        return "Nói";
    }
  }
  switch (skill) {
    case "LISTENING":
      return "Listening";
    case "READING":
      return "Reading";
    case "WRITING":
      return "Writing";
    case "SPEAKING":
      return "Speaking";
  }
}

function humanQuestionTypeLabel(qType: string, locale: "en" | "vi"): string {
  const labels: Record<string, { en: string; vi: string }> = {
    SINGLE_CHOICE: { en: "Single Choice", vi: "Chọn một đáp án" },
    MULTIPLE_CHOICE: { en: "Multiple Choice", vi: "Chọn nhiều đáp án" },
    TRUE_FALSE_NOT_GIVEN: { en: "True / False / Not Given", vi: "True / False / Not Given" },
    YES_NO_NOT_GIVEN: { en: "Yes / No / Not Given", vi: "Yes / No / Not Given" },
    MATCHING_HEADINGS: { en: "Matching Headings", vi: "Nối tiêu đề" },
    MATCHING_INFO: { en: "Matching Information", vi: "Nối thông tin" },
    FILL_BLANK: { en: "Fill in the Blank", vi: "Điền vào chỗ trống" },
    SHORT_ANSWER: { en: "Short Answer", vi: "Trả lời ngắn" },
    SENTENCE_COMPLETION: { en: "Sentence Completion", vi: "Hoàn thành câu" },
    SUMMARY_COMPLETION: { en: "Summary Completion", vi: "Hoàn thành tóm tắt" },
    TABLE_COMPLETION: { en: "Table Completion", vi: "Hoàn thành bảng" },
    DIAGRAM_LABEL: { en: "Diagram / Map Labeling", vi: "Ghi nhãn biểu đồ / bản đồ" },
    FREE_WRITING: { en: "Essay Writing", vi: "Viết luận" },
    SPEAKING_AUDIO: { en: "Speaking Audio", vi: "Ghi âm bài nói" },
    FILE_UPLOAD: { en: "File Upload", vi: "Tải tệp lên" },
  };
  return labels[qType]?.[locale] ?? qType.replace(/_/g, " ");
}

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
    if (key.includes("match") || key.includes("classif")) return "MATCHING_INFO";
    if (key.includes("summary") || key.includes("word_bank")) return "SUMMARY_COMPLETION";
    if (key.includes("sentence")) return "SENTENCE_COMPLETION";
    if (key.includes("table") || key.includes("flowchart") || key.includes("flow_chart")) {
      return "TABLE_COMPLETION";
    }
    if (key.includes("diagram") || key.includes("map") || key.includes("plan_label")) {
      return "DIAGRAM_LABEL";
    }
    if (
      key.includes("multiple") &&
      (key.includes("single") || key.includes("one_answer"))
    ) {
      return "SINGLE_CHOICE";
    }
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
  // Vietnamese skill headings: Nghe, Đọc, Viết, Nói (with optional "Phần" / "Kỹ năng" prefix)
  const ascii = s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/Đ/g, "D")
    .replace(/^(?:PHAN|KY NANG|BAI THI|BAI)\s+/i, "")
    .trim();
  if (/^NGHE(?:\b|\s)/.test(ascii)) return "LISTENING";
  if (/^DOC(?:\b|\s)/.test(ascii)) return "READING";
  if (/^VIET(?:\b|\s)/.test(ascii)) return "WRITING";
  if (/^NOI(?:\b|\s)/.test(ascii)) return "SPEAKING";
  return null;
}

function normalizeModule(raw: string | undefined | null): IeltsModuleKey {
  if (!raw) return "ACADEMIC";
  return raw.toUpperCase().includes("GENERAL") ? "GENERAL_TRAINING" : "ACADEMIC";
}

function normalizeSkillQuestionType(qType: string, skill: IeltsSkillKey): { type: string; coerced: boolean } {
  if (skill === "WRITING") {
    return { type: "FREE_WRITING", coerced: qType !== "FREE_WRITING" };
  }
  if (skill === "SPEAKING") {
    return { type: "SPEAKING_AUDIO", coerced: qType !== "SPEAKING_AUDIO" };
  }
  if (qType === "FREE_WRITING" || qType === "SPEAKING_AUDIO") {
    return { type: "SHORT_ANSWER", coerced: true };
  }
  return { type: qType, coerced: false };
}

const TEXT_COMPLETION_TYPES = new Set([
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
]);

function normalizeOptions(
  raw: unknown,
  qType: string,
): Array<{ key: string; label: string }> {
  if (qType === "TRUE_FALSE_NOT_GIVEN") return [...TFNG_OPTIONS];
  if (qType === "YES_NO_NOT_GIVEN") return [...YNNG_OPTIONS];

  const out: Array<{ key: string; label: string }> = [];
  const seenKeys = new Set<string>();
  const pushUnique = (key: string, label: string) => {
    const k = key.trim();
    const l = label.trim();
    if (!k || !l) return;
    const normK = k.toLowerCase();
    if (seenKeys.has(normK)) return;
    seenKeys.add(normK);
    out.push({ key: k, label: l });
  };

  if (Array.isArray(raw)) {
    raw.forEach((item, idx) => {
      if (typeof item === "string") {
        const m = item.trim().match(/^([A-Za-z0-9]{1,6})[\.\)\:\-]\s+(.+)$/);
        if (m) {
          pushUnique(m[1], m[2]);
        } else if (item.trim()) {
          pushUnique(String.fromCharCode(65 + idx), item);
        }
      } else if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        const key = String(o.key ?? o.id ?? o.letter ?? String.fromCharCode(65 + idx));
        const label = String(o.label ?? o.text ?? o.value ?? "");
        pushUnique(key, label);
      }
    });
  } else if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      pushUnique(k, String(v ?? ""));
    }
  }
  return out;
}

function normalizeSingleAnswerToken(token: string, qType?: string): string {
  const clean = token.trim();
  if (!clean) return "";
  const upper = clean.toUpperCase().replace(/\s+/g, " ");
  if (qType === "TRUE_FALSE_NOT_GIVEN") {
    if (upper === "T" || upper === "TRUE") return "TRUE";
    if (upper === "F" || upper === "FALSE") return "FALSE";
    if (
      upper === "NG" ||
      upper === "N/G" ||
      upper === "N.G." ||
      upper === "N.G" ||
      upper === "NOT GIVEN" ||
      upper === "NOT-GIVEN" ||
      upper === "NOT_GIVEN" ||
      upper === "NOTGIVEN"
    ) {
      return "NOT GIVEN";
    }
  }
  if (qType === "YES_NO_NOT_GIVEN") {
    if (upper === "Y" || upper === "YES") return "YES";
    if (upper === "N" || upper === "NO") return "NO";
    if (
      upper === "NG" ||
      upper === "N/G" ||
      upper === "N.G." ||
      upper === "N.G" ||
      upper === "NOT GIVEN" ||
      upper === "NOT-GIVEN" ||
      upper === "NOT_GIVEN" ||
      upper === "NOTGIVEN"
    ) {
      return "NOT GIVEN";
    }
  }
  return clean;
}

function normalizeAcceptedAnswersText(raw: unknown, qType?: string): string {
  const rawList: string[] = [];
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (v != null && String(v).trim()) rawList.push(String(v).trim());
    }
  } else if (typeof raw === "string" && raw.trim()) {
    rawList.push(raw.trim());
  } else if (typeof raw === "number" && Number.isFinite(raw)) {
    rawList.push(String(raw));
  }

  const expanded: string[] = [];
  for (const item of rawList) {
    const parts =
      qType === "MULTIPLE_CHOICE"
        ? item.split(/\s*(?:\||,|&|\band\b)\s*/i)
        : item.split(/\s*\|\s*/);
    for (const part of parts) {
      const normalized = normalizeSingleAnswerToken(part, qType);
      if (normalized && !expanded.includes(normalized)) {
        expanded.push(normalized);
      }
    }
  }
  return expanded.join(" | ");
}

function defaultPromptMetaForGroup(
  skill: IeltsSkillKey,
  title: string,
  index: number,
  existing: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (skill === "WRITING") {
    const isTask2 = /\btask\s*2\b/i.test(title) || (!/\btask\s*1\b/i.test(title) && index >= 1);
    const minWords =
      typeof existing?.minWords === "number" && Number.isFinite(existing.minWords) && existing.minWords > 0
        ? Math.round(existing.minWords)
        : isTask2
          ? 250
          : 150;
    const recommendedMinutes =
      typeof existing?.recommendedMinutes === "number" &&
      Number.isFinite(existing.recommendedMinutes) &&
      existing.recommendedMinutes > 0
        ? Math.round(existing.recommendedMinutes)
        : isTask2
          ? 40
          : 20;
    return { ...(existing ?? {}), minWords, recommendedMinutes };
  }
  if (skill === "SPEAKING") {
    const explicit = extractExplicitPartKey(title, "SPEAKING");
    const partNum =
      typeof existing?.part === "number" &&
      Number.isFinite(existing.part) &&
      existing.part >= 1 &&
      existing.part <= 3
        ? Math.round(existing.part)
        : explicit?.partNumber ?? Math.min(3, index + 1);
    const prepSec =
      typeof existing?.prepSec === "number" && Number.isFinite(existing.prepSec) && existing.prepSec >= 0
        ? Math.round(existing.prepSec)
        : partNum === 2
          ? 60
          : 0;
    const talkSec =
      typeof existing?.talkSec === "number" && Number.isFinite(existing.talkSec) && existing.talkSec > 0
        ? Math.round(existing.talkSec)
        : partNum === 2
          ? 120
          : partNum === 1
            ? 45
            : 60;
    return { ...(existing ?? {}), part: partNum, prepSec, talkSec };
  }
  return existing;
}

function parseMaxWordsValue(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 1) {
    return String(Math.min(10, Math.round(raw)));
  }
  if (typeof raw === "string" && raw.trim()) {
    const direct = parseNumberWord(raw);
    if (direct && direct >= 1) return String(Math.min(10, direct));
    return extractMaxWordsFromInstruction(raw);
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
  const spans = questions
    .filter((q) => Number.isFinite(q.questionNumber) && q.questionNumber > 0)
    .map((q) => getQuestionNumberSpan(q, q.questionNumber));
  if (spans.length === 0) return null;
  const min = Math.min(...spans.map((s) => s.start));
  const max = Math.max(...spans.map((s) => s.end));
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
    const spans = qs
      .filter((q) => Number.isFinite(q.questionNumber) && q.questionNumber > 0)
      .map((q) => getQuestionNumberSpan(q, q.questionNumber));
    if (spans.length === 0) return null;
    return {
      min: Math.min(...spans.map((s) => s.start)),
      max: Math.max(...spans.map((s) => s.end)),
    };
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

  // Only override group boundaries via 10-question bands when explicit part numbers exceed 4
  // (e.g. mislabeled Part 1..7 across 40 questions) or every group is a pure question-range
  // sub-block ("Questions 1-5", "Questions 6-10", ...). Never forcibly merge distinct
  // topic-titled groups or custom 2-part tests.
  const explicitParts = groups.map((g) => extractExplicitPartKey(g.title, skill));
  const hasExplicitPartAbove4 = explicitParts.some((p) => p !== null && p.partNumber > 4);
  const allRangeSubBlocks =
    skill === "LISTENING" &&
    explicitParts.every((p) => p === null) &&
    groups.every((g) => isQuestionRangeTitle(g.title));
  const useBandConsolidation =
    isMonotonicListening && (hasExplicitPartAbove4 || allRangeSubBlocks);

  const result: BucketEntry[] = [];

  for (const rawGrp of groups) {
    const grp: IeltsBuilderGroup = {
      ...rawGrp,
      questions: [...rawGrp.questions],
    };
    const explicit = extractExplicitPartKey(grp.title, skill);
    const isSubBlock = !explicit && isQuestionRangeTitle(grp.title);
    const band = getListeningBand(grp.questions);

    // 0. Standard IELTS Listening (Q1..30 / Q1..40) when groups are mislabeled "Part 1..7"
    // or pure range-only sub-blocks ("Questions 1-5"): group by 10-question bands.
    if (useBandConsolidation && band !== null) {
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

    // 4. Listening completely untitled sub-group whose question numbers continue in the SAME 10-question Part
    if (
      skill === "LISTENING" &&
      !grp.title.trim() &&
      prev &&
      prev.listeningBand !== null &&
      band !== null &&
      prev.listeningBand === band
    ) {
      const prevMaxQ = Math.max(
        ...prev.group.questions.map((q) =>
          Number.isFinite(q.questionNumber) && q.questionNumber > 0
            ? getQuestionNumberSpan(q, q.questionNumber).end
            : 0,
        ),
      );
      const curMinQ = Math.min(
        ...grp.questions.map((q) =>
          Number.isFinite(q.questionNumber) && q.questionNumber > 0
            ? getQuestionNumberSpan(q, q.questionNumber).start
            : Infinity,
        ),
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

function countDistinctMultiChoiceAnswers(acceptedAnswersText: string): number {
  const seen = new Set<string>();
  for (const raw of acceptedAnswersText.split("|")) {
    for (const part of raw.split(/[,;]/)) {
      const cleaned = part.trim().toUpperCase();
      if (cleaned) seen.add(cleaned);
    }
  }
  return seen.size;
}

function inferMultiChoicePointsFromAnswers(
  type: string,
  acceptedAnswersText: string,
  fallbackPoints: string,
): string {
  if (type !== "MULTIPLE_CHOICE") return fallbackPoints;
  const trimmed = fallbackPoints.trim();
  if (trimmed !== "" && trimmed !== "1") return fallbackPoints;
  const answerCount = countDistinctMultiChoiceAnswers(acceptedAnswersText);
  if (answerCount >= 2) {
    return String(Math.min(6, answerCount));
  }
  return fallbackPoints || "1";
}

function unifySplitMcqInGroup(
  group: IeltsBuilderGroup,
  skill: IeltsSkillKey,
): IeltsBuilderGroup {
  if (skill !== "LISTENING" && skill !== "READING") return group;
  const merged = mergeSplitMultipleChoiceList(
    group.questions,
    (q) => ({
      type: q.type,
      prompt: q.prompt,
      options: q.options,
      acceptedAnswers: q.acceptedAnswersText
        .split("|")
        .map((part) => part.trim())
        .filter(Boolean),
      points: q.points,
    }),
    (runItems, run) => {
      const first = runItems[0];
      const distinctExplanations = Array.from(
        new Set(runItems.map((it) => it.explanation.trim()).filter(Boolean)),
      );
      return {
        ...first,
        type: "MULTIPLE_CHOICE",
        prompt: run.mergedPrompt,
        acceptedAnswersText: run.mergedAcceptedAnswers.join(" | "),
        maxWords: "",
        points: String(run.mergedPoints),
        explanation: distinctExplanations.join(" "),
      };
    },
  );
  if (merged.mergedCount === 0) return group;
  return { ...group, questions: merged.items };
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
  if (!trimmed) return "";
  // Extract a fenced ```json ... ``` block even if the AI added commentary before/after it
  const fencedAny = trimmed.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/i);
  if (fencedAny?.[1]?.trim()) return fencedAny[1].trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return trimmed;
  // Fallback: locate the outermost JSON object or array if surrounded by prose
  const firstObj = trimmed.indexOf("{");
  const lastObj = trimmed.lastIndexOf("}");
  const firstArr = trimmed.indexOf("[");
  const lastArr = trimmed.lastIndexOf("]");
  if (firstObj !== -1 && lastObj > firstObj && (firstArr === -1 || firstObj < firstArr)) {
    return trimmed.slice(firstObj, lastObj + 1).trim();
  }
  if (firstArr !== -1 && lastArr > firstArr) {
    return trimmed.slice(firstArr, lastArr + 1).trim();
  }
  return trimmed;
}

/**
 * Parses a full IELTS mock test or single-section JSON payload (including AI-generated JSON
 * wrapped in markdown code fences) into IeltsBuilderSection[] with rich validation feedback.
 */
export function parseIeltsTestJson(raw: string, locale: "en" | "vi" = "en"): IeltsParseResult {
  const isVi = locale === "vi";
  const emptyStats = { sectionCount: 0, groupCount: 0, questionCount: 0, answeredCount: 0 };
  const cleaned = stripJsonCodeFences(raw);
  if (!cleaned) {
    return { test: null, errors: [], warnings: [], stats: emptyStats };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      test: null,
      errors: [
        isVi
          ? "Định dạng JSON không hợp lệ. Vui lòng kiểm tra dấu ngoặc, dấu nháy và dấu phẩy."
          : "Invalid JSON format. Please check brackets, quotes, and commas.",
      ],
      warnings: [],
      stats: emptyStats,
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  let title = isVi ? "Đề thi thử IELTS đã nhập" : "Imported IELTS Mock Test";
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
        errors: [
          isVi
            ? 'Dữ liệu JSON cần có danh sách "sections" (hoặc một phần thi có "skill" và "groups").'
            : 'JSON must contain a "sections" list (or a single section with "skill" and "groups").',
        ],
        warnings: [],
        stats: emptyStats,
      };
    }
  } else {
    return {
      test: null,
      errors: [
        isVi
          ? "Dữ liệu JSON gốc phải là một đối tượng hoặc danh sách các phần thi."
          : "JSON root must be an object or a list of sections.",
      ],
      warnings: [],
      stats: emptyStats,
    };
  }

  const sections: IeltsBuilderSection[] = [];
  const sectionBySkill = new Map<IeltsSkillKey, IeltsBuilderSection>();

  rawSections.forEach((rawSec, si) => {
    if (!rawSec || typeof rawSec !== "object") {
      errors.push(
        isVi
          ? `Phần ${si + 1}: định dạng không hợp lệ.`
          : `Section ${si + 1}: must be an object.`,
      );
      return;
    }
    const s = rawSec as Record<string, unknown>;
    const skill = normalizeSkill(typeof s.skill === "string" ? s.skill : null);
    if (!skill) {
      errors.push(
        isVi
          ? `Phần ${si + 1}: thiếu kỹ năng hợp lệ (Nghe, Đọc, Viết hoặc Nói).`
          : `Section ${si + 1}: missing valid skill (Listening, Reading, Writing, or Speaking).`,
      );
      return;
    }
    const skillLabel = humanSkillLabel(skill, locale);
    const existingSection = sectionBySkill.get(skill);
    if (existingSection) {
      warnings.push(
        isVi
          ? `Phần ${skillLabel} bị trùng (phần ${si + 1}) đã được gộp vào phần ${skillLabel} trước đó.`
          : `Duplicate ${skillLabel} section (section ${si + 1}) merged into existing ${skillLabel} section.`,
      );
    }

    let durationMin = DEFAULT_DURATIONS[skill];
    if (typeof s.durationMin === "number" && Number.isFinite(s.durationMin) && s.durationMin > 0) {
      durationMin = Math.round(s.durationMin);
    } else if (typeof s.durationSec === "number" && Number.isFinite(s.durationSec) && s.durationSec >= 60) {
      durationMin = Math.round(s.durationSec / 60);
    }

    const rawGroups = Array.isArray(s.groups) ? s.groups : [];
    const groups: IeltsBuilderGroup[] = [];
    const explicitPointsSet = new WeakSet<IeltsBuilderQuestion>();
    let runningQNum = existingSection
      ? Math.max(
          0,
          ...existingSection.groups.flatMap((g) =>
            g.questions.map((q) => {
              const span = getQuestionMarkSpan(q);
              return (q.questionNumber || 0) + span - 1;
            }),
          ),
        ) + 1
      : 1;

    rawGroups.forEach((rawGrp, gi) => {
      if (!rawGrp || typeof rawGrp !== "object") return;
      const g = rawGrp as Record<string, unknown>;
      const rawQuestions = Array.isArray(g.questions) ? g.questions : [];
      const questions: IeltsBuilderQuestion[] = [];

      const groupTitle =
        typeof g.title === "string" && g.title.trim()
          ? g.title.trim()
          : `${skill === "READING" ? "Passage" : skill === "WRITING" ? "Task" : "Part"} ${gi + 1}`;
      const groupInstructions = typeof g.instructions === "string" ? g.instructions.trim() : "";
      const inferredGroupMaxWords = extractMaxWordsFromInstruction(groupInstructions);
      const groupSharedOptions = g.options ?? g.sharedOptions ?? g.wordBank;

      rawQuestions.forEach((rawQ) => {
        if (!rawQ || typeof rawQ !== "object") return;
        const q = rawQ as Record<string, unknown>;
        const rawNormalizedType = normalizeQuestionType(
          typeof q.type === "string" ? q.type : undefined,
          skill,
        );
        const { type: qType, coerced } = normalizeSkillQuestionType(rawNormalizedType, skill);
        const typeLabel = humanQuestionTypeLabel(qType, locale);
        if (coerced) {
          warnings.push(
            isVi
              ? `${skillLabel} Câu ${runningQNum}: đã chuyển dạng câu hỏi sang ${typeLabel} cho phần ${skillLabel}.`
              : `${skillLabel} Q${runningQNum}: adjusted question type to ${typeLabel} for ${skillLabel}.`,
          );
        }
        const prompt = String(q.prompt ?? q.question ?? q.text ?? "").trim();
        if (!prompt) {
          warnings.push(
            isVi
              ? `${skillLabel} nhóm ${gi + 1}: đã bỏ qua một câu hỏi bị trống nội dung.`
              : `${skillLabel} group ${gi + 1}: skipped a question with an empty prompt.`,
          );
          return;
        }
        const rawQuestionOptions = q.options ?? q.choices ?? q.wordBank;
        const canInheritGroupOptions =
          EDITABLE_OPTION_TYPES.has(qType) || OPTIONAL_WORD_BANK_TYPES.has(qType);
        const options = normalizeOptions(
          rawQuestionOptions ?? (canInheritGroupOptions ? groupSharedOptions : undefined),
          qType,
        );
        const hasOptionalBankAttempt =
          OPTIONAL_WORD_BANK_TYPES.has(qType) &&
          rawQuestionOptions !== undefined &&
          rawQuestionOptions !== null &&
          (!Array.isArray(rawQuestionOptions) || rawQuestionOptions.length > 0);
        if ((EDITABLE_OPTION_TYPES.has(qType) || hasOptionalBankAttempt) && options.length < 2) {
          warnings.push(
            isVi
              ? `${skillLabel} Câu ${runningQNum}: dạng ${typeLabel} cần ít nhất 2 lựa chọn — vui lòng kiểm tra lại sau khi nhập.`
              : `${skillLabel} Q${runningQNum}: ${typeLabel} needs at least 2 options — check after import.`,
          );
        }
        const defaultPts = skill === "WRITING" || skill === "SPEAKING" ? "9" : "1";
        const hasExplicitPoints =
          typeof q.points === "number" && Number.isFinite(q.points) && q.points > 0;
        const points = hasExplicitPoints ? String(q.points) : defaultPts;
        const markSpan = getQuestionMarkSpan({ type: qType, points });

        const qNum =
          typeof q.questionNumber === "number" &&
          Number.isFinite(q.questionNumber) &&
          q.questionNumber > 0
            ? Math.round(q.questionNumber)
            : typeof q.number === "number" && Number.isFinite(q.number) && q.number > 0
              ? Math.round(q.number)
              : runningQNum;
        runningQNum = Math.max(runningQNum + markSpan, qNum + markSpan);

        const acceptedAnswersText = normalizeAcceptedAnswersText(
          q.acceptedAnswers ?? q.correctAnswers ?? q.answers ?? q.correctAnswer ?? q.answer ?? q.key,
          qType,
        );
        const hasActiveWordBank =
          OPTIONAL_WORD_BANK_TYPES.has(qType) && options.length >= 2;
        const maxWords =
          TEXT_COMPLETION_TYPES.has(qType) && !hasActiveWordBank
            ? parseMaxWordsValue(q.maxWords) || inferredGroupMaxWords
            : "";

        const builtQuestion: IeltsBuilderQuestion = {
          questionNumber: qNum,
          type: qType,
          prompt,
          options,
          acceptedAnswersText,
          maxWords,
          points,
          explanation: typeof q.explanation === "string" ? q.explanation.trim() : "",
        };
        if (hasExplicitPoints) {
          explicitPointsSet.add(builtQuestion);
        }
        questions.push(builtQuestion);
      });

      if (questions.length === 0) {
        if (skill === "WRITING" || skill === "SPEAKING") {
          const fallbackPrompt =
            typeof g.passageText === "string" && g.passageText.trim()
              ? g.passageText.trim()
              : groupTitle;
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
          warnings.push(
            isVi
              ? `${skillLabel} nhóm "${groupTitle}" không có câu hỏi nào nên đã được bỏ qua.`
              : `${skillLabel} group "${groupTitle}" has no questions and was skipped.`,
          );
          return;
        }
      }

      const rawMeta =
        g.promptMeta && typeof g.promptMeta === "object" && !Array.isArray(g.promptMeta)
          ? (g.promptMeta as Record<string, unknown>)
          : null;

      groups.push({
        title: groupTitle,
        instructions: groupInstructions,
        passageText: typeof g.passageText === "string" ? g.passageText.trim() : "",
        mediaFileId: null,
        mediaFileName: null,
        audioFileId: null,
        audioFileName: null,
        promptMeta: defaultPromptMetaForGroup(skill, groupTitle, gi, rawMeta),
        questions,
      });
    });

    const finalizeJsonGroup = (grp: IeltsBuilderGroup): IeltsBuilderGroup => {
      const unified = unifySplitMcqInGroup(grp, skill);
      if (skill === "LISTENING" || skill === "READING") {
        for (const q of unified.questions) {
          if (!explicitPointsSet.has(q)) {
            q.points = inferMultiChoicePointsFromAnswers(
              q.type,
              q.acceptedAnswersText,
              q.points,
            );
          }
        }
      }
      return unified;
    };

    if (existingSection) {
      existingSection.groups = consolidateSectionGroups(skill, [
        ...existingSection.groups,
        ...groups,
      ]).map(finalizeJsonGroup);
      if (!existingSection.transcript && typeof s.transcript === "string" && s.transcript.trim()) {
        existingSection.transcript = s.transcript.trim();
      }
      return;
    }

    const consolidatedGroups = consolidateSectionGroups(skill, groups).map(finalizeJsonGroup);
    if (consolidatedGroups.length === 0) {
      warnings.push(
        isVi
          ? `Phần ${skillLabel} không có nhóm câu hỏi hợp lệ nào.`
          : `${skillLabel} section had no valid question groups.`,
      );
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
      errors:
        errors.length > 0
          ? errors
          : [
              isVi
                ? "Không tìm thấy phần thi IELTS hợp lệ nào trong dữ liệu JSON."
                : "No valid IELTS sections found in JSON.",
            ],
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
    sharedOptions?: Array<{ key: string; label: string }>;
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
  const inlineSharedOptions: Array<{ key: string; label: string }> = [];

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

  const hasNumberedQuestions = lines.some((rawLine) =>
    /^(?:Q\s*)?\d{1,3}\s*[\.\)\:\-]\s+.+$/i.test(rawLine.trim()),
  );

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Inline answer line: "Answer: TRUE" or "Ans: B"
    const ansLine = line.match(/^(?:answer|ans|key)\s*[:\-]\s*(.+)$/i);
    if (ansLine && current) {
      current.inlineAnswer = normalizeAcceptedAnswersText(ansLine[1]);
      continue;
    }

    // Shared option bank heading before numbered questions (e.g. "Comments:", "List of Headings:")
    if (!current && hasNumberedQuestions && OPTION_BANK_HEADER_RE.test(line)) {
      continue;
    }

    // Choice option line: "A. Option", "B) Option", "i. Heading", "x. Heading", "xv. Heading"
    const optLine = line.match(OPTION_LINE_RE);
    if (optLine && (current || hasNumberedQuestions)) {
      const rawKey = optLine[1];
      const key = /^[A-P]$/.test(rawKey) ? rawKey.toUpperCase() : rawKey.toLowerCase();
      const entry = { key, label: optLine[2].trim() };
      if (current) {
        current.options.push(entry);
      } else {
        inlineSharedOptions.push(entry);
      }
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

    // Wrapped continuation of a numbered question (or its last option) instead of splitting into a bogus question
    if (hasNumberedQuestions && current && current.number !== null) {
      let cont = line;
      const bracketAns = cont.match(/\s*\[(?:ans(?:wer)?\s*[:=]\s*)?([^\]]+)\]\s*$/i);
      if (bracketAns && /ans(?:wer)?\s*[:=]/i.test(bracketAns[0])) {
        current.inlineAnswer = normalizeAcceptedAnswersText(bracketAns[1]);
        cont = cont.slice(0, bracketAns.index).trim();
      } else {
        const arrowAns = cont.match(/\s*=>\s*(.+)$/);
        if (arrowAns) {
          current.inlineAnswer = normalizeAcceptedAnswersText(arrowAns[1]);
          cont = cont.slice(0, arrowAns.index).trim();
        }
      }
      if (cont) {
        if (current.options.length > 0) {
          const lastOpt = current.options[current.options.length - 1];
          lastOpt.label = `${lastOpt.label} ${cont}`.trim();
        } else {
          current.prompt = `${current.prompt} ${cont}`.trim();
        }
      }
      continue;
    }

    // Unnumbered line (one-question-per-line mode): treat as a new question line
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

  const cleanSharedOptions = (
    defaults.sharedOptions && defaults.sharedOptions.length > 0
      ? defaults.sharedOptions
      : inlineSharedOptions
  )
    .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
    .filter((o) => o.key && o.label);

  let matchedAnswers = 0;
  let runningNum = defaults.startNumber;
  const questions: IeltsBuilderQuestion[] = parsedItems.map((item, idx) => {
    const qNum = item.number ?? runningNum;
    const defaultSupportsOptions =
      EDITABLE_OPTION_TYPES.has(defaults.defaultType) ||
      OPTIONAL_WORD_BANK_TYPES.has(defaults.defaultType);
    const effectiveType =
      item.options.length >= 2 && !defaultSupportsOptions
        ? "SINGLE_CHOICE"
        : defaults.defaultType;

    const defaultBlankOptions =
      effectiveType === "MATCHING_HEADINGS"
        ? [
            { key: "i", label: "" },
            { key: "ii", label: "" },
            { key: "iii", label: "" },
            { key: "iv", label: "" },
          ]
        : [
            { key: "A", label: "" },
            { key: "B", label: "" },
            { key: "C", label: "" },
            { key: "D", label: "" },
          ];

    const options =
      effectiveType === "TRUE_FALSE_NOT_GIVEN"
        ? [...TFNG_OPTIONS]
        : effectiveType === "YES_NO_NOT_GIVEN"
          ? [...YNNG_OPTIONS]
          : EDITABLE_OPTION_TYPES.has(effectiveType)
            ? item.options.length >= 2
              ? item.options
              : cleanSharedOptions.length >= 2
                ? cleanSharedOptions.map((o) => ({ ...o }))
                : defaultBlankOptions
            : OPTIONAL_WORD_BANK_TYPES.has(effectiveType)
              ? item.options.length >= 2
                ? item.options
                : cleanSharedOptions.length >= 2
                  ? cleanSharedOptions.map((o) => ({ ...o }))
                  : []
              : [];

    let answer = normalizeAcceptedAnswersText(item.inlineAnswer, effectiveType);
    if (!answer) {
      const answerFromItem = item.number != null ? byNumber.get(item.number) : undefined;
      const answerFromNum = byNumber.get(qNum);
      if (answerFromItem !== undefined) {
        answer = normalizeAcceptedAnswersText(answerFromItem, effectiveType);
      } else if (answerFromNum !== undefined) {
        answer = normalizeAcceptedAnswersText(answerFromNum, effectiveType);
      } else if (byNumber.size === 0 && sequential[idx]) {
        answer = normalizeAcceptedAnswersText(sequential[idx], effectiveType);
      }
    }
    if (answer) matchedAnswers += 1;

    const hasActiveWordBank =
      OPTIONAL_WORD_BANK_TYPES.has(effectiveType) && options.length >= 2;
    const resolvedPoints = inferMultiChoicePointsFromAnswers(
      effectiveType,
      answer,
      defaults.points ?? "1",
    );
    runningNum = qNum + getQuestionMarkSpan({ type: effectiveType, points: resolvedPoints });

    return {
      questionNumber: qNum,
      type: effectiveType,
      prompt: item.prompt,
      options,
      acceptedAnswersText: answer,
      maxWords:
        TEXT_COMPLETION_TYPES.has(effectiveType) && !hasActiveWordBank
          ? (defaults.maxWords ?? "")
          : "",
      points: resolvedPoints,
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
export function parseIeltsTestText(raw: string, locale: "en" | "vi" = "en"): IeltsParseResult {
  const isVi = locale === "vi";
  const emptyStats = { sectionCount: 0, groupCount: 0, questionCount: 0, answeredCount: 0 };
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return { test: null, errors: [], warnings: [], stats: emptyStats };
  }

  const lines = normalized.split("\n");
  let title = isVi ? "Đề thi thử IELTS đã nhập" : "Imported IELTS Mock Test";
  let description = "";
  let moduleType: IeltsModuleKey = "ACADEMIC";

  const sections: IeltsBuilderSection[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  let activeSection: IeltsBuilderSection | null = null;
  let activeGroup: IeltsBuilderGroup | null = null;
  let activeType: string | null = null;
  let activeMaxWords = "";
  let sharedBlockOptions: Array<{ key: string; label: string }> = [];
  let currentQuestion: IeltsBuilderQuestion | null = null;
  const getActiveSkill = (): IeltsSkillKey | undefined => activeSection?.skill;
  let mode: "header" | "passage" | "questions" | "answers" | "transcript" = "header";
  let passageLines: string[] = [];
  let transcriptLines: string[] = [];
  let answerLines: string[] = [];
  let answerScope: "section" | "global" = "section";

  const flushQuestion = () => {
    if (currentQuestion && activeGroup) {
      const acceptsOptionBank =
        EDITABLE_OPTION_TYPES.has(currentQuestion.type) ||
        OPTIONAL_WORD_BANK_TYPES.has(currentQuestion.type);
      if (
        currentQuestion.options.length === 0 &&
        sharedBlockOptions.length >= 2 &&
        acceptsOptionBank
      ) {
        currentQuestion.options = sharedBlockOptions.map((o) => ({ ...o }));
      }
      if (
        currentQuestion.options.length >= 2 &&
        !acceptsOptionBank &&
        currentQuestion.type !== "TRUE_FALSE_NOT_GIVEN" &&
        currentQuestion.type !== "YES_NO_NOT_GIVEN"
      ) {
        currentQuestion.type = "SINGLE_CHOICE";
      }
      if (
        OPTIONAL_WORD_BANK_TYPES.has(currentQuestion.type) &&
        currentQuestion.options.length >= 2
      ) {
        currentQuestion.maxWords = "";
      }
      if (currentQuestion.acceptedAnswersText) {
        currentQuestion.acceptedAnswersText = normalizeAcceptedAnswersText(
          currentQuestion.acceptedAnswersText,
          currentQuestion.type,
        );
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
        /^(?:##?\s*)?(listening|reading|writing|speaking|nghe|đọc|doc|viết|viet|nói|noi)\s*(?:answers?|key|đáp\s+án)?\s*:?\s*$/i,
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
        const mappedAnswer = byNumber.get(q.questionNumber);
        if (mappedAnswer !== undefined) {
          q.acceptedAnswersText = normalizeAcceptedAnswersText(mappedAnswer, q.type);
        } else if (byNumber.size === 0 && sequential[seqIdx]) {
          q.acceptedAnswersText = normalizeAcceptedAnswersText(sequential[seqIdx], q.type);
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
    const sec = activeSection ?? ensureSection("READING");
    const grp: IeltsBuilderGroup = {
      title:
        groupTitle.trim() ||
        `${sec.skill === "READING" ? "Passage" : "Part"} ${sec.groups.length + 1}`,
      instructions: "",
      passageText: "",
      mediaFileId: null,
      mediaFileName: null,
      audioFileId: null,
      audioFileName: null,
      promptMeta: null,
      questions: [],
    };
    sec.groups.push(grp);
    activeGroup = grp;
    activeType = null;
    activeMaxWords = "";
    sharedBlockOptions = [];
    mode = "passage";
    return grp;
  };

  const applyQuestionBlockHeader = (heading: string) => {
    flushQuestion();
    flushPassage();
    sharedBlockOptions = [];
    const grp = activeGroup ?? startGroup("Part 1");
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
      if (!grp.instructions) {
        grp.instructions = cleanHeading;
      } else if (
        !grp.instructions.toLowerCase().includes(cleanHeading.toLowerCase())
      ) {
        grp.instructions = `${grp.instructions}\n${cleanHeading}`;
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
      if (/^(?:answers?|answer\s+key|đáp\s+án)\b/i.test(heading)) {
        flushQuestion();
        flushPassage();
        flushTranscript();
        mode = "answers";
        answerScope = "global";
        continue;
      }
      if (
        mode === "answers" &&
        answerScope === "global" &&
        /^(listening|reading|writing|speaking|nghe|đọc|doc|viết|viet|nói|noi)\s*(?:answers?|key|đáp\s+án)?\s*:?\s*$/i.test(heading)
      ) {
        const subSkill = normalizeSkill(heading.replace(/\s*(?:answers?|key|đáp\s+án)?\s*:?\s*$/i, ""));
        if (subSkill && sections.some((s) => s.skill === subSkill)) {
          answerLines.push(trimmed);
          continue;
        }
      }
      const skill = normalizeSkill(heading.replace(/\(.*?\)/g, "").trim());
      if (skill) {
        flushQuestion();
        flushPassage();
        flushTranscript();
        if (activeSection) {
          applyAnswerLines(answerScope === "global" ? sections : [activeSection]);
        }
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
    // Allowed to exit per-section "answers" mode (or start a brand-new section), while still
    // letting global "# Answers" blocks route per-skill answer headings to already-parsed sections.
    if (
      mode !== "transcript" &&
      /^(?:IELTS\s+)?(?:LISTENING|READING|WRITING|SPEAKING|NGHE|ĐỌC|DOC|VIẾT|VIET|NÓI|NOI)(?:\s*\(\d+\s*(?:m|min|mins|minutes?|phút|p)\))?$/i.test(
        trimmed,
      ) &&
      trimmed === trimmed.toUpperCase()
    ) {
      const skill = normalizeSkill(
        trimmed.replace(/^IELTS\s+/i, "").replace(/\(.*?\)/g, "").trim(),
      );
      const isGlobalAnswerSubheading =
        mode === "answers" &&
        answerScope === "global" &&
        skill !== null &&
        sections.some((s) => s.skill === skill) &&
        !/\(/.test(trimmed) &&
        !/^IELTS\s+/i.test(trimmed);
      if (skill && !isGlobalAnswerSubheading) {
        flushQuestion();
        flushPassage();
        flushTranscript();
        if (activeSection) {
          applyAnswerLines(answerScope === "global" ? sections : [activeSection]);
        }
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
      if (/^(?:answers?|answer\s+key|đáp\s+án)\b/i.test(heading)) {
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
      if (
        mode === "answers" &&
        answerScope === "global" &&
        /^(listening|reading|writing|speaking|nghe|đọc|doc|viết|viet|nói|noi)\s*(?:answers?|key|đáp\s+án)?\s*:?\s*$/i.test(heading)
      ) {
        const subSkill = normalizeSkill(heading.replace(/\s*(?:answers?|key|đáp\s+án)?\s*:?\s*$/i, ""));
        if (subSkill && sections.some((s) => s.skill === subSkill)) {
          answerLines.push(trimmed);
          continue;
        }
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
    // Preserve non-question Markdown subheadings (e.g. "### Opening Hours") when inside passage mode.
    const h3 = trimmed.match(/^###\s+(.+)$/);
    if (h3) {
      const heading = h3[1].trim();
      if (/^(?:answers?|answer\s+key|đáp\s+án|dap\s+an)\b/i.test(heading)) {
        flushQuestion();
        flushPassage();
        mode = "answers";
        answerScope = activeSection ? "section" : "global";
        continue;
      }
      const looksLikeQuestionHeading =
        isQuestionRangeTitle(heading) ||
        /\b(?:TFNG|YNNG|MCQ|FILL_BLANK|SHORT_ANSWER|SENTENCE_COMPLETION|SUMMARY_COMPLETION|TABLE_COMPLETION|DIAGRAM_LABEL|MATCHING_HEADINGS|MATCHING_INFO|SINGLE_CHOICE|MULTIPLE_CHOICE|max\s+\d+\s+words?)\b/i.test(
          heading,
        );
      if (mode === "passage" && activeGroup && !looksLikeQuestionHeading) {
        passageLines.push(rawLine.trimEnd());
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

    // Plain keyword line: "Answers:" / "Answer Key:" / "Đáp án:" / "Transcript:"
    if (/^(?:answers?|answer\s+key|đáp\s+án|dap\s+an)\s*:?\s*$/i.test(trimmed)) {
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
      const grp = activeGroup ?? startGroup("Part 1");
      const instrVal = instrMatch[1].trim();
      const inferredMax = extractMaxWordsFromInstruction(instrVal);
      if (inferredMax) activeMaxWords = inferredMax;
      if (!grp.instructions) {
        grp.instructions = instrVal;
      } else if (!grp.instructions.toLowerCase().includes(instrVal.toLowerCase())) {
        grp.instructions = `${grp.instructions}\n${instrVal}`;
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
      currentQuestion.acceptedAnswersText = normalizeAcceptedAnswersText(
        ansInline[1],
        currentQuestion.type,
      );
      continue;
    }

    // Shared option list header before numbered questions (e.g. "List of Headings:", "Comments:", "Word Bank:")
    if (mode === "questions" && !currentQuestion && OPTION_BANK_HEADER_RE.test(trimmed)) {
      continue;
    }

    // Choice option line right after a question OR as a shared block list (e.g. Matching Headings i..xv / A..P)
    const optMatch = trimmed.match(OPTION_LINE_RE);
    if (optMatch && (currentQuestion || mode === "questions")) {
      const rawKey = optMatch[1];
      const key = /^[A-P]$/.test(rawKey) ? rawKey.toUpperCase() : rawKey.toLowerCase();
      const entry = { key, label: optMatch[2].trim() };
      if (currentQuestion) {
        currentQuestion.options.push(entry);
      } else {
        sharedBlockOptions.push(entry);
      }
      continue;
    }

    // Numbered question line: "1. Question...", "1) Question...", "1: Question...", "1 - Question..."
    const qMatch = trimmed.match(/^(?:Q\s*)?(\d{1,3})\s*(?:[\.\)\:]|\-(?!\s*\d))\s+(.+)$/i);
    if (qMatch) {
      flushQuestion();
      flushPassage();
      if (!activeGroup) startGroup("Part 1");
      mode = "questions";

      let prompt = qMatch[2].trim();
      let inlineAnswer = "";
      const arrowAns = prompt.match(/\s*=>\s*(.+)$/);
      if (arrowAns) {
        inlineAnswer = arrowAns[1].trim();
        prompt = prompt.slice(0, arrowAns.index).trim();
      } else {
        const bracketAns = prompt.match(/\s*\[(?:ans(?:wer)?\s*[:=]\s*)([^\]]+)\]\s*$/i);
        if (bracketAns) {
          inlineAnswer = bracketAns[1].trim();
          prompt = prompt.slice(0, bracketAns.index).trim();
        }
      }

      const curSkill = getActiveSkill() ?? "READING";
      const rawInferredType =
        activeType ??
        (curSkill === "WRITING"
          ? "FREE_WRITING"
          : curSkill === "SPEAKING"
            ? "SPEAKING_AUDIO"
            : /_{3,}/.test(prompt)
              ? "FILL_BLANK"
              : "SHORT_ANSWER");
      const { type: inferredType } = normalizeSkillQuestionType(rawInferredType, curSkill);

      const inferredOptions =
        inferredType === "TRUE_FALSE_NOT_GIVEN"
          ? [...TFNG_OPTIONS]
          : inferredType === "YES_NO_NOT_GIVEN"
            ? [...YNNG_OPTIONS]
            : (EDITABLE_OPTION_TYPES.has(inferredType) ||
                  OPTIONAL_WORD_BANK_TYPES.has(inferredType)) &&
                sharedBlockOptions.length >= 2
              ? sharedBlockOptions.map((o) => ({ ...o }))
              : [];
      const hasWordBank =
        OPTIONAL_WORD_BANK_TYPES.has(inferredType) && inferredOptions.length >= 2;

      currentQuestion = {
        questionNumber: Number(qMatch[1]),
        type: inferredType,
        prompt,
        options: inferredOptions,
        acceptedAnswersText: normalizeAcceptedAnswersText(inlineAnswer, inferredType),
        maxWords: TEXT_COMPLETION_TYPES.has(inferredType) && !hasWordBank ? activeMaxWords : "",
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
      passageLines.push(rawLine.trimEnd());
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

  // Ensure Writing / Speaking groups get default promptMeta + task question automatically
  for (const s of sections) {
    let qNum = 1;
    s.groups.forEach((g, gi) => {
      g.promptMeta = defaultPromptMetaForGroup(s.skill, g.title, gi, g.promptMeta);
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
    });
    s.groups = consolidateSectionGroups(
      s.skill,
      s.groups.filter((g) => g.questions.length > 0),
    ).map((g) => {
      const unified = unifySplitMcqInGroup(g, s.skill);
      if (s.skill === "LISTENING" || s.skill === "READING") {
        for (const q of unified.questions) {
          q.points = inferMultiChoicePointsFromAnswers(
            q.type,
            q.acceptedAnswersText,
            q.points,
          );
        }
      }
      return unified;
    });
  }

  const validSections = sections.filter((s) => s.groups.length > 0);
  if (validSections.length === 0) {
    return {
      test: null,
      errors: [
        isVi
          ? "Không nhận diện được câu hỏi nào. Hãy dùng dòng đánh số (1. ...) bên dưới các tiêu đề # Reading / # Listening / # Writing / # Speaking."
          : "No questions were detected. Use numbered lines (1. ...) under # Reading / # Listening / # Writing / # Speaking.",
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
    title: test.title.trim(),
    description: test.description,
    module: test.module,
    status,
    sections: test.sections.map((s) => ({
      skill: s.skill,
      durationSec: Math.min(
        10800,
        Math.max(
          60,
          Number.isFinite(s.durationMin) && s.durationMin > 0
            ? Math.round(s.durationMin * 60)
            : DEFAULT_DURATIONS[s.skill] * 60,
        ),
      ),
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
        questions: g.questions.map((q, qi) => {
          const cleanOptions =
            q.type === "TRUE_FALSE_NOT_GIVEN"
              ? [...TFNG_OPTIONS]
              : q.type === "YES_NO_NOT_GIVEN"
                ? [...YNNG_OPTIONS]
                : hasEditableOptionBank(q.type, q.options)
                  ? q.options
                      .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
                      .filter((o) => o.key && o.label)
                      .slice(0, 30)
                  : [];
          const hasWordBank =
            OPTIONAL_WORD_BANK_TYPES.has(q.type) && cleanOptions.length >= 2;
          const parsedMaxWords =
            TEXT_COMPLETION_TYPES.has(q.type) && !hasWordBank && q.maxWords
              ? Number(q.maxWords)
              : NaN;
          const safeMaxWords =
            Number.isFinite(parsedMaxWords) && parsedMaxWords >= 1
              ? Math.min(10, Math.floor(parsedMaxWords))
              : null;
          const parsedPoints = Number(q.points);
          const fallbackPoints = s.skill === "WRITING" || s.skill === "SPEAKING" ? 9 : 1;
          const safePoints =
            Number.isFinite(parsedPoints) && parsedPoints > 0
              ? Math.min(100, parsedPoints)
              : fallbackPoints;
          const safeQNum = Math.min(
            200,
            Math.max(
              1,
              Number.isFinite(q.questionNumber) && q.questionNumber > 0
                ? Math.floor(q.questionNumber)
                : qi + 1,
            ),
          );
          return {
            questionNumber: safeQNum,
            type: q.type,
            prompt: q.prompt.trim() || "Question",
            options: cleanOptions,
            acceptedAnswers: parseCanonicalAcceptedAnswers(
              q.type,
              q.acceptedAnswersText,
              cleanOptions,
            ),
            maxWords: safeMaxWords,
            points: safePoints,
            explanation: q.explanation.trim() || null,
          };
        }),
      })),
    })),
  };
}

export const IELTS_AI_CONVERSION_PROMPT = `Convert the IELTS mock test material I paste below into ONE valid JSON object that matches our IELTS Test Creator schema. Output raw JSON only (no commentary before or after). Preserve ALL original visual structure and text formatting (headings, bold, italics, nested bullet/numbered lists, tables, blockquotes, paragraph breaks) using clean Markdown inside string fields.

{
  "title": "Cambridge IELTS 19 — Test 1",
  "description": "Short summary of the mock test",
  "module": "ACADEMIC",
  "sections": [
    {
      "skill": "LISTENING",
      "durationMin": 30,
      "audioMode": "SINGLE",
      "instructions": "",
      "transcript": "Optional full audio transcript (only if provided in source)",
      "groups": [
        {
          "title": "Part 1 — Topic Name",
          "instructions": "Questions 1–5: Write **ONE WORD AND/OR A NUMBER** for each answer.\\nQuestions 6–10: Choose the correct letter, **A**, **B** or **C**.",
          "passageText": "## Customer Booking Form\\n\\n### Basic Details\\n- Customer surname: **[1]**\\n- Membership type:\\n  - Standard (*includes gym*)\\n  - Premium\\n\\n| Service | Frequency | Notes |\\n| --- | --- | --- |\\n| Pool access | Weekly | Bring ID |",
          "questions": [
            {
              "questionNumber": 1,
              "type": "FILL_BLANK",
              "prompt": "Customer surname: ______",
              "acceptedAnswers": ["Harrison"],
              "maxWords": 1,
              "points": 1,
              "explanation": "Optional brief explanation with **quoted keywords**."
            },
            {
              "questionNumber": 6,
              "type": "SINGLE_CHOICE",
              "prompt": "Which day is **cheapest**?",
              "options": [
                { "key": "A", "label": "Monday" },
                { "key": "B", "label": "Wednesday" },
                { "key": "C", "label": "Friday" }
              ],
              "acceptedAnswers": ["A"],
              "points": 1
            }
          ]
        },
        {
          "title": "Part 2 — Campus Map & Facilities",
          "instructions": "Questions 15–16: Label the map below. Write the correct letter, **A–E**, next to Questions 15–16.",
          "questions": [
            {
              "questionNumber": 15,
              "type": "DIAGRAM_LABEL",
              "prompt": "Visitor Information Desk",
              "options": [
                { "key": "A", "label": "A" },
                { "key": "B", "label": "B" },
                { "key": "C", "label": "C" },
                { "key": "D", "label": "D" },
                { "key": "E", "label": "E" }
              ],
              "acceptedAnswers": ["B"],
              "points": 1
            },
            {
              "questionNumber": 16,
              "type": "DIAGRAM_LABEL",
              "prompt": "Bicycle Parking",
              "options": [
                { "key": "A", "label": "A" },
                { "key": "B", "label": "B" },
                { "key": "C", "label": "C" },
                { "key": "D", "label": "D" },
                { "key": "E", "label": "E" }
              ],
              "acceptedAnswers": ["E"],
              "points": 1
            }
          ]
        },
        {
          "title": "Part 3 — Product Design Discussion",
          "instructions": "Questions 21–22: Choose **TWO** letters, **A–E**.\\nQuestions 23–24: Choose answers from the box and write the correct letter, **A–C**, next to Questions 23–24.",
          "questions": [
            {
              "questionNumber": 21,
              "type": "MULTIPLE_CHOICE",
              "prompt": "Which **TWO** features of the prototype do both students like?",
              "options": [
                { "key": "A", "label": "its low production cost" },
                { "key": "B", "label": "its bright colour scheme" },
                { "key": "C", "label": "its lightweight frame" },
                { "key": "D", "label": "its battery life" },
                { "key": "E", "label": "its waterproof casing" }
              ],
              "acceptedAnswers": ["C", "E"],
              "points": 2
            },
            {
              "questionNumber": 23,
              "type": "MATCHING_INFO",
              "prompt": "the cycle helmet",
              "options": [
                { "key": "A", "label": "It is too expensive for most buyers." },
                { "key": "B", "label": "Its weight could be reduced." },
                { "key": "C", "label": "The materials are hard to recycle." }
              ],
              "acceptedAnswers": ["B"],
              "points": 1
            },
            {
              "questionNumber": 24,
              "type": "MATCHING_INFO",
              "prompt": "the folding lock",
              "options": [
                { "key": "A", "label": "It is too expensive for most buyers." },
                { "key": "B", "label": "Its weight could be reduced." },
                { "key": "C", "label": "The materials are hard to recycle." }
              ],
              "acceptedAnswers": ["A"],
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
          "title": "Passage 1 — Passage Title",
          "instructions": "Questions 1–5: Do the following statements agree with the information in the passage? Write **TRUE**, **FALSE** or **NOT GIVEN**.\\nQuestions 6–8: Choose the correct heading (**i–vi**).\\nQuestions 9–10: Complete the summary using the list of words, **A–D**, below.",
          "passageText": "## Passage Title\\n\\n*Optional subtitle or deck preserved in italics.*\\n\\n**A** First paragraph with **bold terms** and *italicized titles* preserved.\\n\\n**B** Second paragraph separated by a blank line (\\n\\n).\\n\\n> Quoted excerpts or inset callouts preserved as blockquotes.",
          "questions": [
            {
              "questionNumber": 1,
              "type": "TRUE_FALSE_NOT_GIVEN",
              "prompt": "Statement text...",
              "acceptedAnswers": ["TRUE"],
              "points": 1
            },
            {
              "questionNumber": 6,
              "type": "MATCHING_HEADINGS",
              "prompt": "Paragraph A",
              "options": [
                { "key": "i", "label": "First heading" },
                { "key": "ii", "label": "Second heading" },
                { "key": "iii", "label": "Third heading" }
              ],
              "acceptedAnswers": ["ii"],
              "points": 1
            },
            {
              "questionNumber": 9,
              "type": "SUMMARY_COMPLETION",
              "prompt": "Early architects relied on ______ to cool indoor halls.",
              "options": [
                { "key": "A", "label": "courtyards" },
                { "key": "B", "label": "turbines" },
                { "key": "C", "label": "glaciers" },
                { "key": "D", "label": "pipelines" }
              ],
              "acceptedAnswers": ["A"],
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
          "instructions": "You should spend about **20 minutes** on this task. Write at least **150 words**.",
          "passageText": "The table below shows energy use by sector.\\n\\n*Summarise the information by selecting and reporting the main features, and make comparisons where relevant.*\\n\\n| Sector | 2015 | 2025 |\\n| --- | ---: | ---: |\\n| Transport | 38% | 31% |\\n| Industry | 42% | 39% |",
          "promptMeta": { "minWords": 150, "recommendedMinutes": 20 },
          "questions": [
            { "questionNumber": 1, "type": "FREE_WRITING", "prompt": "Write your Task 1 response.", "points": 9 }
          ]
        },
        {
          "title": "Writing Task 2",
          "instructions": "You should spend about **40 minutes** on this task. Write at least **250 words**.",
          "passageText": "Full Task 2 essay prompt with **key question** and paragraph breaks preserved...",
          "promptMeta": { "minWords": 250, "recommendedMinutes": 40 },
          "questions": [
            { "questionNumber": 2, "type": "FREE_WRITING", "prompt": "Write your Task 2 essay.", "points": 9 }
          ]
        }
      ]
    },
    {
      "skill": "SPEAKING",
      "durationMin": 14,
      "groups": [
        {
          "title": "Speaking Part 1 — Introduction",
          "instructions": "Answer the examiner's introductory questions.",
          "passageText": "**Topic:** Hometown & Daily Routine",
          "promptMeta": { "part": 1, "prepSec": 0, "talkSec": 45 },
          "questions": [
            { "questionNumber": 1, "type": "SPEAKING_AUDIO", "prompt": "Where are you from?", "points": 9 }
          ]
        },
        {
          "title": "Speaking Part 2 — Cue Card",
          "instructions": "You have **1 minute** to prepare and **2 minutes** to speak.",
          "passageText": "**Describe a book that influenced you.**\\n\\nYou should say:\\n- what the book is\\n- when you read it\\n- why it influenced you\\n\\n*and explain how it changed your perspective.*",
          "promptMeta": { "part": 2, "prepSec": 60, "talkSec": 120 },
          "questions": [
            { "questionNumber": 2, "type": "SPEAKING_AUDIO", "prompt": "Record your 2-minute Part 2 talk.", "points": 9 }
          ]
        },
        {
          "title": "Speaking Part 3 — Discussion",
          "instructions": "Discuss the broader ideas related to Part 2.",
          "passageText": "**Topic:** Reading habits in modern society",
          "promptMeta": { "part": 3, "prepSec": 0, "talkSec": 60 },
          "questions": [
            { "questionNumber": 3, "type": "SPEAKING_AUDIO", "prompt": "How have reading habits changed over the last decade?", "points": 9 }
          ]
        }
      ]
    }
  ]
}

Allowed values:
- "module": "ACADEMIC" | "GENERAL_TRAINING"
- "audioMode" (LISTENING only): "SINGLE" (one full audio file, default) | "PER_SECTION" (separate audio file per Part)
- Listening/Reading question "type": SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE_NOT_GIVEN, YES_NO_NOT_GIVEN, MATCHING_HEADINGS, MATCHING_INFO, FILL_BLANK, SHORT_ANSWER, SENTENCE_COMPLETION, SUMMARY_COMPLETION, TABLE_COMPLETION, DIAGRAM_LABEL
- Writing question "type": FREE_WRITING only
- Speaking question "type": SPEAKING_AUDIO only

Strict structure, formatting & grading rules (must match the IELTS Test Creator):
1. Single-skill or full tests: ONLY include skills present in my material (e.g. if I paste a Listening-only or Reading-only test, include only that one section).
2. ONE group per Part / Passage / Task:
   - Listening: ONE group per Part (e.g. "Part 1 — ...", "Part 2 — ...", "Part 3 — ...", "Part 4 — ..."). NEVER split a Part into separate groups when the question type changes — keep ALL questions for that Part inside one group's "questions" array and combine sub-range instructions in "instructions" separated by \\n.
   - Reading: ONE group per Passage ("Passage 1 — ...", "Passage 2 — ...", "Passage 3 — ...") with the full passage text in "passageText" and ALL questions for that passage in its "questions" array.
   - Writing: ONE group per Task ("Writing Task 1", "Writing Task 2") with "promptMeta": { "minWords", "recommendedMinutes" }.
   - Speaking: ONE group per Part ("Speaking Part 1", "Speaking Part 2 — Cue Card", "Speaking Part 3") with "promptMeta": { "part", "prepSec", "talkSec" }.
3. Listening notes vs transcript: Put student-visible forms/notes/tables (with [1], [2] blank markers) in each Part's "passageText". Put the spoken audio script ONLY in the section's "transcript" field — never inside "passageText".
4. Options, Matching & Word Banks (CRITICAL — do NOT misclassify Matching as SINGLE_CHOICE):
   - Use SINGLE_CHOICE ONLY when each question has its own distinct set of choices (e.g. Q21 has A–C about timing, Q22 has different A–C about cost).
   - Use MATCHING_INFO whenever 2+ questions pick from a shared box/list (Listening comments/opinions A–H, Reading matching information/features/people/sentence endings A–G). Put the IDENTICAL shared { "key", "label" } options array on every question in that matching set so the runner groups them into one shared drag-and-drop / dropdown bank.
   - Use MATCHING_HEADINGS for paragraph-to-heading tasks (Roman numeral keys i–xii).
   - Use DIAGRAM_LABEL (with letter options A–I when labeling a map/plan/diagram from a letter box; or without options + maxWords when typing labels), SUMMARY_COMPLETION (with word-bank options A–J when a word box is given; or without options + maxWords when typing words from the passage), and TABLE_COMPLETION (same: include options if a word/letter box is given, otherwise omit options and set maxWords).
   - SINGLE_CHOICE, MULTIPLE_CHOICE, MATCHING_HEADINGS, and MATCHING_INFO MUST include at least 2 options as { "key": "...", "label": "..." } with unique keys.
   - TRUE_FALSE_NOT_GIVEN and YES_NO_NOT_GIVEN do not need an "options" array.
5. Answer key formatting (critical for auto-grading):
   - TRUE_FALSE_NOT_GIVEN: acceptedAnswers MUST be ["TRUE"], ["FALSE"], or ["NOT GIVEN"].
   - YES_NO_NOT_GIVEN: acceptedAnswers MUST be ["YES"], ["NO"], or ["NOT GIVEN"].
   - SINGLE_CHOICE / MATCHING_* / word-bank completion (SUMMARY_COMPLETION, TABLE_COMPLETION, DIAGRAM_LABEL with options): put the correct option key, e.g. ["B"] or ["iv"].
   - MULTIPLE_CHOICE ("Choose TWO/THREE letters", e.g. Questions 21–22): NEVER split into separate "(First answer)" / "(Second answer)" questions. ALWAYS create ONE MULTIPLE_CHOICE question with "questionNumber" set to the first number in the range (e.g. 21), "points" set to the number of required answers (e.g. 2 for "Choose TWO" or 3 for "Choose THREE"), and ALL required option keys in "acceptedAnswers" (e.g. ["C", "E"]). Number the next question after the skipped slot(s) (e.g. 23 after a 2-point Q21, or 24 after a 3-point Q21). Partial credit is awarded automatically.
   - Typed completion / Short Answer (FILL_BLANK, SHORT_ANSWER, SENTENCE_COMPLETION, and SUMMARY_COMPLETION / TABLE_COMPLETION / DIAGRAM_LABEL without options): include all valid answer variants in acceptedAnswers (e.g. ["15", "fifteen", "$15"]) and set integer "maxWords" (1–10) whenever a word limit applies.
6. Preserve ALL original formatting using clean Markdown (CRITICAL — never flatten formatted source material into plain unformatted text):
   - Headings & subheadings: preserve passage titles, form headers, and section headings using Markdown headings (## Title, ### Subheading, #### Sub-section) inside "passageText".
   - Bold & italics: preserve **bold** emphasis (word-limit caps such as **ONE WORD ONLY**, **NO MORE THAN TWO WORDS AND/OR A NUMBER**, Reading paragraph labels **A**, **B**, **C**, form field labels, key words like **NOT** / **TWO**) and *italics* (book/journal titles, scientific/foreign terms, subtitles, and exam notes such as *NB You may use any letter more than once.* or *Summarise the information...*).
   - Lists & hierarchy: preserve bulleted lists (- item), nested sub-bullets indented with 2 spaces (  - sub-item), and numbered lists (1. item) in Listening notes, forms, Reading summary boxes, and Speaking cue cards.
   - Tables: convert EVERY table, schedule, form grid, or data matrix (Listening table completion, Reading comparison tables, Writing Task 1 data tables) into standard Markdown pipe tables (| Col 1 | Col 2 |\\n| --- | --- |\\n| Val 1 | Val 2 |). Keep blank markers ([1], ______) intact inside table cells.
   - Blockquotes & callouts: preserve quoted excerpts, epigraphs, or boxed notices with > ....
   - Paragraphs & spacing: keep paragraph breaks as \\n\\n and intentional single line breaks as \\n inside JSON strings. Never collapse paragraphs, bullet hierarchies, or tables onto one line.
   - Blanks vs horizontal rules: use ______ for fill-in-the-blank gaps in question prompts and [1], [2] (or ______) in Listening notes/tables. Use --- (never ___) if a visual divider line is needed.
   - Markdown is rendered across "passageText", "instructions", question "prompt", option "label", and "explanation". Use clean Markdown only — never output raw HTML tags.
7. Preserve exact question numbers (1–40) and optionally add a brief "explanation" per question.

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

import { z } from "zod";
import { QuestionTypeSchema } from "@/lib/schemas";
import {
  FALLBACK_TFNG_OPTIONS,
  FALLBACK_YNNG_OPTIONS,
  OPTIONAL_WORD_BANK_TYPES,
  REQUIRED_OPTION_TYPES,
} from "@/lib/ielts/question-interaction";
import { parseCanonicalAcceptedAnswers } from "./accepted-answers";

export interface ImportedQuestionRow {
  groupTitle: string;
  passageText?: string;
  questionNumber?: number;
  type: z.infer<typeof QuestionTypeSchema>;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  acceptedAnswers: string[];
  maxWords?: number | null;
  points: number;
  explanation?: string;
}

export interface ImportParseResult {
  rows: ImportedQuestionRow[];
  errors: string[];
}

function parseCsvRecords(raw: string): string[][] {
  const input = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;
  let justClosed = false;

  const pushRow = () => {
    row.push(current.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
    row = [];
    current = "";
    justClosed = false;
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
          justClosed = true;
        }
      } else {
        current += ch;
      }
    } else if (ch === ",") {
      row.push(current.trim());
      current = "";
      justClosed = false;
    } else if (ch === "\n") {
      pushRow();
    } else if (ch === '"' && !justClosed && current.trim().length === 0) {
      inQuotes = true;
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.length > 0 || row.length > 0) {
    pushRow();
  }
  return rows;
}

// Match single letter keys (A-H, a-h) or valid Roman numerals (i..xii), NOT English words like "mix:" or "dim:"
const OPTION_KEY_PREFIX_RE =
  /^([A-Za-z]|x(?:ii|i)?|ix|v?i{1,3}|iv|v)\s*:\s*(.+)$/i;

const CHOICE_TYPES_REQUIRING_OPTIONS = REQUIRED_OPTION_TYPES;

const JSON_STRING_OPTION_PREFIX_RE =
  /^([A-P]|x(?:v|iv|i{0,3})|ix|iv|vi{0,3}|i{1,3})\s*[\.\)\:]\s+(.+)$/;

function normalizeJsonOptionEntry(
  opt: string | { key: string; label: string },
  index: number,
): { key: string; label: string } {
  if (typeof opt === "string") {
    const trimmed = opt.trim();
    const match = trimmed.match(JSON_STRING_OPTION_PREFIX_RE);
    if (match) {
      const rawKey = match[1];
      const key = /^[A-P]$/.test(rawKey) ? rawKey.toUpperCase() : rawKey.toLowerCase();
      return { key, label: match[2].trim() };
    }
    return { key: String.fromCharCode(65 + index), label: trimmed };
  }
  return { key: opt.key.trim(), label: opt.label.trim() };
}

function resolveDefaultVerdictOptions(
  type: string,
  options: Array<{ key: string; label: string }>,
): Array<{ key: string; label: string }> {
  if (options.length > 0) return options;
  if (type === "TRUE_FALSE_NOT_GIVEN") return FALLBACK_TFNG_OPTIONS.map((o) => ({ ...o }));
  if (type === "YES_NO_NOT_GIVEN") return FALLBACK_YNNG_OPTIONS.map((o) => ({ ...o }));
  return options;
}

function canonicalizeImportedAnswers(
  type: string,
  rawAnswers: string[],
  options: Array<{ key: string; label: string }>,
): string[] {
  const joined = rawAnswers
    .map((a) => a.trim())
    .filter(Boolean)
    .join("|");
  if (!joined) return [];
  return parseCanonicalAcceptedAnswers(type, joined, options);
}

function humanQuestionTypeLabel(type: string, locale: "en" | "vi"): string {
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
  return labels[type]?.[locale] ?? type.replace(/_/g, " ");
}

function formatSchemaIssue(issue: z.ZodIssue, locale: "en" | "vi"): string {
  const isVi = locale === "vi";
  const field = String(issue.path[0] ?? "");
  switch (field) {
    case "prompt":
      return isVi ? "thiếu nội dung câu hỏi" : "missing question prompt";
    case "type":
      return isVi ? "loại câu hỏi không được hỗ trợ" : "unsupported question type";
    case "maxWords":
      return isVi
        ? "số từ tối đa phải là số nguyên từ 1 đến 10"
        : "max words must be a whole number between 1 and 10";
    case "points":
      return isVi
        ? "điểm số phải nằm trong khoảng từ 0 đến 100"
        : "points must be a number between 0 and 100";
    case "questionNumber":
      return isVi
        ? "số thứ tự câu hỏi phải là số nguyên dương"
        : "question number must be a positive whole number";
    case "options":
      return isVi ? "định dạng phương án không hợp lệ" : "invalid options format";
    case "acceptedAnswers":
      return isVi ? "định dạng đáp án không hợp lệ" : "invalid accepted answers format";
    default:
      return isVi ? "dữ liệu câu hỏi không hợp lệ" : "invalid question field";
  }
}

function validateImportedOptions(
  type: string,
  options: Array<{ key: string; label: string }>,
  locale: "en" | "vi" = "en",
): string | null {
  const isRequired = CHOICE_TYPES_REQUIRING_OPTIONS.has(type);
  const isOptionalBankWithOptions = OPTIONAL_WORD_BANK_TYPES.has(type) && options.length > 0;
  if (!isRequired && !isOptionalBankWithOptions) return null;
  const isVi = locale === "vi";
  const cleaned = options.filter((o) => o.key.trim() && o.label.trim());
  if (cleaned.length < 2) {
    const typeLabel = humanQuestionTypeLabel(type, locale);
    return isVi
      ? `dạng ${typeLabel} cần ít nhất 2 phương án.`
      : `${typeLabel} requires at least 2 options.`;
  }
  const seen = new Set<string>();
  for (const o of cleaned) {
    const k = o.key.trim().toLowerCase();
    if (seen.has(k)) {
      return isVi
        ? `trùng mã phương án "${o.key}".`
        : `duplicate option key "${o.key}".`;
    }
    seen.add(k);
  }
  return null;
}

const JsonImportItemSchema = z.object({
  groupTitle: z.string().optional(),
  passageText: z.string().optional(),
  questionNumber: z.number().int().positive().optional(),
  type: QuestionTypeSchema.default("SINGLE_CHOICE"),
  prompt: z.string().trim().min(1),
  options: z
    .array(
      z.union([
        z.object({ key: z.string(), label: z.string() }),
        z.string(),
      ]),
    )
    .optional()
    .default([]),
  acceptedAnswers: z.array(z.string()).optional().default([]),
  maxWords: z.number().int().positive().max(10).nullable().optional(),
  points: z.number().finite().positive().max(100).optional().default(1),
  explanation: z.string().optional(),
});

export function parseQuestionsImport(
  raw: string,
  format: "json" | "csv",
  locale: "en" | "vi" = "en",
): ImportParseResult {
  const isVi = locale === "vi";
  const defaultGroupTitle = isVi ? "Câu hỏi đã nhập" : "Imported Questions";
  const errors: string[] = [];
  const rows: ImportedQuestionRow[] = [];

  if (format === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {
        rows: [],
        errors: [
          isVi
            ? "Định dạng JSON không hợp lệ. Vui lòng kiểm tra cú pháp và thử lại."
            : "Invalid JSON format. Please check syntax and try again.",
        ],
      };
    }
    const list = Array.isArray(parsed)
      ? parsed
      : typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { questions?: unknown[] }).questions)
        ? (parsed as { questions: unknown[] }).questions
        : null;

    if (!list) {
      return {
        rows: [],
        errors: [
          isVi
            ? 'Dữ liệu JSON phải là danh sách câu hỏi hoặc chứa mục "questions".'
            : 'JSON must be a list of question objects or contain a "questions" list.',
        ],
      };
    }

    const rootSharedOptions =
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      Array.isArray((parsed as { sharedOptions?: unknown[] }).sharedOptions)
        ? (parsed as { sharedOptions: Array<string | { key: string; label: string }> }).sharedOptions
            .filter(
              (entry): entry is string | { key: string; label: string } =>
                typeof entry === "string" ||
                (typeof entry === "object" &&
                  entry !== null &&
                  typeof (entry as { key?: unknown }).key === "string" &&
                  typeof (entry as { label?: unknown }).label === "string"),
            )
            .map((opt, oi) => normalizeJsonOptionEntry(opt, oi))
        : [];

    list.forEach((item, idx) => {
      const check = JsonImportItemSchema.safeParse(item);
      if (!check.success) {
        const uniqueReasons = [...new Set(check.error.issues.map((i) => formatSchemaIssue(i, locale)))];
        errors.push(
          isVi
            ? `Dòng ${idx + 1}: ${uniqueReasons.join(", ")}.`
            : `Row ${idx + 1}: ${uniqueReasons.join(", ")}.`,
        );
        return;
      }
      const d = check.data;
      const itemNormalized = d.options.map((opt, oi) => normalizeJsonOptionEntry(opt, oi));
      const canUseShared =
        CHOICE_TYPES_REQUIRING_OPTIONS.has(d.type) ||
        OPTIONAL_WORD_BANK_TYPES.has(d.type);
      const rawOptions =
        itemNormalized.length > 0
          ? itemNormalized
          : canUseShared && rootSharedOptions.length > 0
            ? rootSharedOptions.map((o) => ({ ...o }))
            : [];
      const normalizedOptions = resolveDefaultVerdictOptions(d.type, rawOptions);
      const optErr = validateImportedOptions(d.type, normalizedOptions, locale);
      if (optErr) {
        errors.push(isVi ? `Dòng ${idx + 1}: ${optErr}` : `Row ${idx + 1}: ${optErr}`);
        return;
      }
      const hasWordBank =
        OPTIONAL_WORD_BANK_TYPES.has(d.type) && normalizedOptions.length >= 2;
      rows.push({
        groupTitle: d.groupTitle?.trim() || defaultGroupTitle,
        passageText: d.passageText,
        questionNumber: d.questionNumber,
        type: d.type,
        prompt: d.prompt,
        options: normalizedOptions,
        acceptedAnswers: canonicalizeImportedAnswers(d.type, d.acceptedAnswers, normalizedOptions),
        maxWords: hasWordBank ? null : (d.maxWords ?? null),
        points: d.points,
        explanation: d.explanation,
      });
    });

    return { rows, errors };
  }

  // CSV format: groupTitle,passageText,questionNumber,type,prompt,options,acceptedAnswers,maxWords,points,explanation
  // options separated by "|", acceptedAnswers separated by "|"
  const records = parseCsvRecords(raw);

  if (records.length < 2) {
    return {
      rows: [],
      errors: [
        isVi
          ? "Tệp CSV cần có dòng tiêu đề và ít nhất một dòng câu hỏi."
          : "CSV must contain a header row and at least one question row.",
      ],
    };
  }

  const header = records[0].map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  const idxOf = (name: string) => header.indexOf(name.toLowerCase());
  const promptIdx = idxOf("prompt");
  const typeIdx = idxOf("type");
  if (promptIdx === -1) {
    return {
      rows: [],
      errors: [
        isVi
          ? "Dòng tiêu đề CSV cần có cột 'prompt'."
          : "CSV header must include a 'prompt' column.",
      ],
    };
  }

  const optIdx = idxOf("options");
  const ansIdx = idxOf("acceptedanswers");
  const groupIdx = idxOf("grouptitle");
  const passageIdx = idxOf("passagetext");
  const qNumIdx = idxOf("questionnumber");
  const maxWordsIdx = idxOf("maxwords");
  const pointsIdx = idxOf("points");
  const expIdx = idxOf("explanation");

  for (let i = 1; i < records.length; i++) {
    const cols = records[i];
    const prompt = cols[promptIdx] ?? "";
    if (!prompt) {
      errors.push(
        isVi ? `Dòng ${i + 1}: thiếu nội dung câu hỏi.` : `Line ${i + 1}: missing question prompt.`,
      );
      continue;
    }
    const rawType = (typeIdx >= 0 ? cols[typeIdx] : "SINGLE_CHOICE") || "SINGLE_CHOICE";
    const typeCheck = QuestionTypeSchema.safeParse(rawType.toUpperCase());
    if (!typeCheck.success) {
      errors.push(
        isVi
          ? `Dòng ${i + 1}: loại câu hỏi "${rawType}" không được hỗ trợ.`
          : `Line ${i + 1}: unsupported question type "${rawType}".`,
      );
      continue;
    }

    const options =
      optIdx >= 0 && cols[optIdx]
        ? cols[optIdx]
            .split("|")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((entry, oi) => {
              const m = OPTION_KEY_PREFIX_RE.exec(entry);
              if (m) {
                return { key: m[1].trim(), label: m[2].trim() };
              }
              return { key: String.fromCharCode(65 + oi), label: entry };
            })
        : [];

    const acceptedAnswers =
      ansIdx >= 0 && cols[ansIdx]
        ? cols[ansIdx]
            .split("|")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    const rawPoints = pointsIdx >= 0 && cols[pointsIdx] ? Number(cols[pointsIdx]) : 1;
    const rawMaxWords = maxWordsIdx >= 0 && cols[maxWordsIdx] ? Number(cols[maxWordsIdx]) : null;
    const rawQNum = qNumIdx >= 0 && cols[qNumIdx] ? Number(cols[qNumIdx]) : null;

    if (rawMaxWords !== null && (!Number.isFinite(rawMaxWords) || rawMaxWords < 1 || rawMaxWords > 10)) {
      errors.push(
        isVi
          ? `Dòng ${i + 1}: số từ tối đa phải từ 1 đến 10.`
          : `Line ${i + 1}: max words must be between 1 and 10.`,
      );
      continue;
    }
    const normalizedOptions = resolveDefaultVerdictOptions(typeCheck.data, options);
    const optErr = validateImportedOptions(typeCheck.data, normalizedOptions, locale);
    if (optErr) {
      errors.push(isVi ? `Dòng ${i + 1}: ${optErr}` : `Line ${i + 1}: ${optErr}`);
      continue;
    }

    const hasWordBank =
      OPTIONAL_WORD_BANK_TYPES.has(typeCheck.data) && normalizedOptions.length >= 2;

    rows.push({
      groupTitle: (groupIdx >= 0 && cols[groupIdx]) || defaultGroupTitle,
      passageText: passageIdx >= 0 && cols[passageIdx] ? cols[passageIdx] : undefined,
      questionNumber: rawQNum && Number.isInteger(rawQNum) && rawQNum > 0 ? rawQNum : undefined,
      type: typeCheck.data,
      prompt,
      options: normalizedOptions,
      acceptedAnswers: canonicalizeImportedAnswers(
        typeCheck.data,
        acceptedAnswers,
        normalizedOptions,
      ),
      maxWords:
        !hasWordBank && rawMaxWords && Number.isFinite(rawMaxWords) && rawMaxWords > 0
          ? Math.floor(rawMaxWords)
          : null,
      points: Number.isFinite(rawPoints) && rawPoints > 0 && rawPoints <= 100 ? rawPoints : 1,
      explanation: expIdx >= 0 && cols[expIdx] ? cols[expIdx] : undefined,
    });
  }

  return { rows, errors };
}

export function groupImportedRows(rows: ImportedQuestionRow[]) {
  const map = new Map<string, ImportedQuestionRow[]>();
  for (const row of rows) {
    const key = row.groupTitle || "Imported Questions";
    const list = map.get(key) ?? [];
    list.push(row);
    map.set(key, list);
  }
  return [...map.entries()].map(([title, items]) => {
    let nextQNum = 1;
    return {
      title,
      instructions: "",
      passageText: items.find((r) => r.passageText)?.passageText ?? null,
      questions: items.map((r) => {
        const assigned =
          typeof r.questionNumber === "number" &&
          Number.isInteger(r.questionNumber) &&
          r.questionNumber > 0
            ? r.questionNumber
            : nextQNum;
        nextQNum = Math.max(nextQNum + 1, assigned + 1);
        return {
          questionNumber: assigned,
          type: r.type,
          prompt: r.prompt,
          options: r.options,
          acceptedAnswers: r.acceptedAnswers,
          maxWords: r.maxWords ?? null,
          points: r.points,
          explanation: r.explanation ?? null,
        };
      }),
    };
  });
}

export { parseCanonicalAcceptedAnswers } from "./accepted-answers";
export { SAMPLE_IMPORT_CSV, SAMPLE_IMPORT_JSON } from "./question-samples";

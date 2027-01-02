import { z } from "zod";
import { QuestionTypeSchema } from "@/lib/schemas";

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

const CHOICE_TYPES_REQUIRING_OPTIONS = new Set([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
]);

function validateImportedOptions(
  type: string,
  options: Array<{ key: string; label: string }>,
): string | null {
  if (!CHOICE_TYPES_REQUIRING_OPTIONS.has(type)) return null;
  const cleaned = options.filter((o) => o.key.trim() && o.label.trim());
  if (cleaned.length < 2) {
    return `${type} requires at least 2 options.`;
  }
  const seen = new Set<string>();
  for (const o of cleaned) {
    const k = o.key.trim().toLowerCase();
    if (seen.has(k)) return `duplicate option key "${o.key}".`;
    seen.add(k);
  }
  return null;
}

const JsonImportItemSchema = z.object({
  groupTitle: z.string().optional().default("Imported Questions"),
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

export function parseQuestionsImport(raw: string, format: "json" | "csv"): ImportParseResult {
  const errors: string[] = [];
  const rows: ImportedQuestionRow[] = [];

  if (format === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      return { rows: [], errors: [`Invalid JSON: ${e instanceof Error ? e.message : "parse error"}`] };
    }
    const list = Array.isArray(parsed)
      ? parsed
      : typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { questions?: unknown[] }).questions)
        ? (parsed as { questions: unknown[] }).questions
        : null;

    if (!list) {
      return { rows: [], errors: ["JSON must be an array of question objects or { questions: [...] }"] };
    }

    list.forEach((item, idx) => {
      const check = JsonImportItemSchema.safeParse(item);
      if (!check.success) {
        errors.push(`Row ${idx + 1}: ${check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")}`);
        return;
      }
      const d = check.data;
      const normalizedOptions = d.options.map((opt, oi) =>
        typeof opt === "string" ? { key: String.fromCharCode(65 + oi), label: opt } : opt,
      );
      const optErr = validateImportedOptions(d.type, normalizedOptions);
      if (optErr) {
        errors.push(`Row ${idx + 1}: ${optErr}`);
        return;
      }
      rows.push({
        groupTitle: d.groupTitle,
        passageText: d.passageText,
        questionNumber: d.questionNumber,
        type: d.type,
        prompt: d.prompt,
        options: normalizedOptions,
        acceptedAnswers: d.acceptedAnswers,
        maxWords: d.maxWords ?? null,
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
    return { rows: [], errors: ["CSV must contain a header row and at least one question row."] };
  }

  const header = records[0].map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  const idxOf = (name: string) => header.indexOf(name.toLowerCase());
  const promptIdx = idxOf("prompt");
  const typeIdx = idxOf("type");
  if (promptIdx === -1) {
    return { rows: [], errors: ["CSV header must include a 'prompt' column."] };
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
      errors.push(`Line ${i + 1}: missing prompt.`);
      continue;
    }
    const rawType = (typeIdx >= 0 ? cols[typeIdx] : "SINGLE_CHOICE") || "SINGLE_CHOICE";
    const typeCheck = QuestionTypeSchema.safeParse(rawType.toUpperCase());
    if (!typeCheck.success) {
      errors.push(`Line ${i + 1}: unsupported type "${rawType}".`);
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
      errors.push(`Line ${i + 1}: maxWords must be between 1 and 10.`);
      continue;
    }
    const optErr = validateImportedOptions(typeCheck.data, options);
    if (optErr) {
      errors.push(`Line ${i + 1}: ${optErr}`);
      continue;
    }

    rows.push({
      groupTitle: (groupIdx >= 0 && cols[groupIdx]) || "Imported Questions",
      passageText: passageIdx >= 0 && cols[passageIdx] ? cols[passageIdx] : undefined,
      questionNumber: rawQNum && Number.isInteger(rawQNum) && rawQNum > 0 ? rawQNum : undefined,
      type: typeCheck.data,
      prompt,
      options,
      acceptedAnswers,
      maxWords: rawMaxWords && Number.isFinite(rawMaxWords) && rawMaxWords > 0 ? Math.floor(rawMaxWords) : null,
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

export function parseCanonicalAcceptedAnswers(
  type: string,
  rawText: string,
  options: Array<{ key: string; label: string }>,
): string[] {
  const splitPattern = type === "MULTIPLE_CHOICE" ? /[|,;]/ : /\|/;
  const tokens = rawText
    .split(splitPattern)
    .map((s) => s.trim())
    .filter(Boolean);
  if (type === "TRUE_FALSE_NOT_GIVEN") {
    return tokens.map((tok) => {
      const upper = tok.toUpperCase().replace(/\s+/g, " ");
      if (upper === "T" || upper === "TRUE") return "TRUE";
      if (upper === "F" || upper === "FALSE") return "FALSE";
      if (upper === "NG" || upper === "NOT GIVEN" || upper === "NOTGIVEN") return "NOT GIVEN";
      return upper;
    });
  }
  if (type === "YES_NO_NOT_GIVEN") {
    return tokens.map((tok) => {
      const upper = tok.toUpperCase().replace(/\s+/g, " ");
      if (upper === "Y" || upper === "YES") return "YES";
      if (upper === "N" || upper === "NO") return "NO";
      if (upper === "NG" || upper === "NOT GIVEN" || upper === "NOTGIVEN") return "NOT GIVEN";
      return upper;
    });
  }
  if (type === "MULTIPLE_CHOICE") {
    const keyMap = new Map(options.map((o) => [o.key.trim().toUpperCase(), o.key.trim()]));
    return Array.from(
      new Set(
        tokens.map((tok) => {
          const upper = tok.toUpperCase();
          return keyMap.get(upper) ?? upper;
        }),
      ),
    );
  }
  return tokens;
}

export { SAMPLE_IMPORT_CSV, SAMPLE_IMPORT_JSON } from "./question-samples";

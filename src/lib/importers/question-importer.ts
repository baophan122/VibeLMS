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

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

const JsonImportItemSchema = z.object({
  groupTitle: z.string().optional().default("Imported Questions"),
  passageText: z.string().optional(),
  questionNumber: z.number().int().positive().optional(),
  type: QuestionTypeSchema.default("SINGLE_CHOICE"),
  prompt: z.string().min(1),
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
  maxWords: z.number().int().positive().nullable().optional(),
  points: z.number().positive().optional().default(1),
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
      rows.push({
        groupTitle: d.groupTitle,
        passageText: d.passageText,
        questionNumber: d.questionNumber,
        type: d.type,
        prompt: d.prompt,
        options: d.options.map((opt, oi) =>
          typeof opt === "string" ? { key: String.fromCharCode(65 + oi), label: opt } : opt,
        ),
        acceptedAnswers: d.acceptedAnswers,
        maxWords: d.maxWords ?? null,
        points: d.points,
        explanation: d.explanation,
      });
    });

    return { rows, errors };
  }

  // CSV format: groupTitle,type,prompt,options,acceptedAnswers,maxWords,points,explanation
  // options separated by "|", acceptedAnswers separated by "|"
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { rows: [], errors: ["CSV must contain a header row and at least one question row."] };
  }

  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idxOf = (name: string) => header.indexOf(name.toLowerCase());
  const promptIdx = idxOf("prompt");
  const typeIdx = idxOf("type");
  if (promptIdx === -1) {
    return { rows: [], errors: ["CSV header must include a 'prompt' column."] };
  }

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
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

    const optIdx = idxOf("options");
    const ansIdx = idxOf("acceptedanswers");
    const groupIdx = idxOf("grouptitle");
    const maxWordsIdx = idxOf("maxwords");
    const pointsIdx = idxOf("points");
    const expIdx = idxOf("explanation");

    const options =
      optIdx >= 0 && cols[optIdx]
        ? cols[optIdx]
            .split("|")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((entry, oi) => {
              const colon = entry.indexOf(":");
              if (colon > 0 && colon <= 4) {
                return { key: entry.slice(0, colon).trim(), label: entry.slice(colon + 1).trim() };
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

    const rawPoints = pointsIdx >= 0 ? Number(cols[pointsIdx]) : 1;
    const rawMaxWords = maxWordsIdx >= 0 && cols[maxWordsIdx] ? Number(cols[maxWordsIdx]) : null;

    rows.push({
      groupTitle: (groupIdx >= 0 && cols[groupIdx]) || "Imported Questions",
      type: typeCheck.data,
      prompt,
      options,
      acceptedAnswers,
      maxWords: rawMaxWords && Number.isFinite(rawMaxWords) ? Math.floor(rawMaxWords) : null,
      points: Number.isFinite(rawPoints) && rawPoints > 0 ? rawPoints : 1,
      explanation: expIdx >= 0 ? cols[expIdx] : undefined,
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
  return [...map.entries()].map(([title, items]) => ({
    title,
    instructions: "",
    passageText: items.find((r) => r.passageText)?.passageText ?? null,
    questions: items.map((r, idx) => ({
      questionNumber: r.questionNumber ?? idx + 1,
      type: r.type,
      prompt: r.prompt,
      options: r.options,
      acceptedAnswers: r.acceptedAnswers,
      maxWords: r.maxWords ?? null,
      points: r.points,
      explanation: r.explanation ?? null,
    })),
  }));
}

export const SAMPLE_IMPORT_JSON = JSON.stringify(
  {
    questions: [
      {
        groupTitle: "Reading Comprehension Drill",
        type: "TRUE_FALSE_NOT_GIVEN",
        prompt: "Urban gardens reduce summer street temperatures in all European capitals.",
        options: [
          { key: "TRUE", label: "TRUE" },
          { key: "FALSE", label: "FALSE" },
          { key: "NOT GIVEN", label: "NOT GIVEN" },
        ],
        acceptedAnswers: ["NOT GIVEN"],
        points: 1,
        explanation: "The passage mentions selected cities, not all European capitals.",
      },
      {
        groupTitle: "Reading Comprehension Drill",
        type: "FILL_BLANK",
        prompt: "Write NO MORE THAN TWO WORDS: Cities capture rainwater using permeable ____.",
        acceptedAnswers: ["pavements", "pavement"],
        maxWords: 2,
        points: 1,
      },
    ],
  },
  null,
  2,
);

export const SAMPLE_IMPORT_CSV = `groupTitle,type,prompt,options,acceptedAnswers,maxWords,points,explanation
Grammar Collocations,SINGLE_CHOICE,"Choose the best verb: Scientists ___ out a three-year study.",A:made|B:carried|C:took|D:did,B,,1,"'Carry out a study' is the standard academic collocation."
Vocabulary Completion,FILL_BLANK,"Complete with ONE word: The proposal met with fierce ____ from residents.",,opposition,1,1,`;

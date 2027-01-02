import { parseIpaInput } from "./ipa";
import { extractPartOfSpeechFromTerm } from "./pos-parser";

export interface ImportedFlashcard {
  term: string;
  definition: string;
  exampleSentence?: string;
  exampleTranslation?: string;
  ipa?: string;
  ipaUs?: string;
  partOfSpeech?: string;
  collocations?: string[];
  synonyms?: string[];
}

export interface FlashcardImportResult {
  cards: ImportedFlashcard[];
  errors: string[];
}

function stripBom(raw: string): string {
  return raw.replace(/^\uFEFF/, "");
}

function unquoteCsvField(raw: string): string {
  const s = raw.trim();
  if (s.length < 2 || !s.startsWith('"') || !s.endsWith('"')) return s;
  for (let i = 1; i < s.length - 1; i++) {
    if (s[i] === '"') {
      if (s[i + 1] === '"') {
        i++;
      } else {
        return s;
      }
    }
  }
  return s.slice(1, -1).replace(/""/g, '"').trim();
}

function splitFirstCsvField(line: string, delimiter: string): [string, string] | null {
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      return [cur.trim(), line.slice(i + 1).trim()];
    } else {
      cur += ch;
    }
  }
  return null;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cols: string[] = [];
  let cur = "";
  let inQuotes = false;
  let justClosedQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else {
        cur += ch;
      }
    } else if (ch === delimiter) {
      cols.push(cur.trim());
      cur = "";
      justClosedQuote = false;
    } else if (ch === '"' && !justClosedQuote && cur.trim().length === 0) {
      inQuotes = true;
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function splitCsvRecords(raw: string, delimiter: string): string[][] {
  const input = stripBom(raw).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQuotes = false;
  let justClosedQuote = false;

  const pushRow = () => {
    row.push(cur.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
    row = [];
    cur = "";
    justClosedQuote = false;
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else {
        cur += ch;
      }
    } else if (ch === delimiter) {
      row.push(cur.trim());
      cur = "";
      justClosedQuote = false;
    } else if (ch === "\n") {
      pushRow();
    } else if (ch === '"' && !justClosedQuote && cur.trim().length === 0) {
      inQuotes = true;
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    pushRow();
  }
  return rows;
}

function applyAutoPos(
  rawTerm: string,
  explicitPos?: string,
  autoDetectPos = true,
): {
  term: string;
  partOfSpeech?: string;
} {
  const cleanExplicit = explicitPos?.trim() || undefined;
  if (cleanExplicit) {
    return { term: rawTerm.trim(), partOfSpeech: cleanExplicit.slice(0, 32) };
  }
  if (!autoDetectPos) {
    return { term: rawTerm.trim(), partOfSpeech: undefined };
  }
  const deduced = extractPartOfSpeechFromTerm(rawTerm);
  if (deduced.extracted && deduced.partOfSpeech) {
    return { term: deduced.term, partOfSpeech: deduced.partOfSpeech.slice(0, 32) };
  }
  return { term: rawTerm.trim(), partOfSpeech: undefined };
}

/**
 * Supports:
 * - "json": Array of card objects or { cards: [...] }
 * - "tsv": Quizlet copy-paste (Term <tab> Definition [<tab> Example <tab> IPA <tab> POS])
 * - "csv": Comma-separated with optional header row
 */
export function parseFlashcardsImport(
  raw: string,
  format: "tsv" | "csv" | "json",
  options?: { autoDetectPos?: boolean; locale?: "en" | "vi" },
): FlashcardImportResult {
  const autoDetectPos = options?.autoDetectPos !== false;
  const isVi = options?.locale === "vi";
  const cleanRaw = stripBom(raw);
  const errors: string[] = [];
  const cards: ImportedFlashcard[] = [];

  if (format === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleanRaw);
    } catch (e) {
      return {
        cards: [],
        errors: [
          isVi
            ? `JSON không hợp lệ: ${e instanceof Error ? e.message : "lỗi phân tích cú pháp"}`
            : `Invalid JSON: ${e instanceof Error ? e.message : "parse error"}`,
        ],
      };
    }
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { cards?: unknown[] }).cards)
        ? (parsed as { cards: unknown[] }).cards
        : null;
    if (!list) {
      return {
        cards: [],
        errors: [
          isVi
            ? "JSON phải là một mảng thẻ hoặc dạng { cards: [...] }."
            : "JSON must be an array of cards or { cards: [...] }.",
        ],
      };
    }
    list.forEach((item, idx) => {
      if (!item || typeof item !== "object") {
        errors.push(
          isVi ? `Mục ${idx + 1}: phải là một đối tượng hợp lệ.` : `Item ${idx + 1}: must be an object.`,
        );
        return;
      }
      const o = item as Record<string, unknown>;
      const rawTerm = String(o.term ?? "").trim();
      const definition = String(o.definition ?? "").trim();
      if (!rawTerm || !definition) {
        errors.push(
          isVi
            ? `Mục ${idx + 1}: cần có cả từ vựng và nghĩa.`
            : `Item ${idx + 1}: both 'term' and 'definition' are required.`,
        );
        return;
      }
      const { term, partOfSpeech } = applyAutoPos(
        rawTerm,
        o.partOfSpeech ? String(o.partOfSpeech) : undefined,
        autoDetectPos,
      );
      if (!term) {
        errors.push(
          isVi
            ? `Mục ${idx + 1}: cần có cả từ vựng và nghĩa.`
            : `Item ${idx + 1}: both 'term' and 'definition' are required.`,
        );
        return;
      }
      const parsedIpa = parseIpaInput(
        o.ipa ? String(o.ipa) : undefined,
        o.ipaUs ? String(o.ipaUs) : undefined,
      );
      const rawExampleVi = o.exampleTranslation ?? o.exampleVi;
      cards.push({
        term: term.slice(0, 120),
        definition: definition.slice(0, 600),
        exampleSentence: o.exampleSentence ? String(o.exampleSentence).trim().slice(0, 500) : undefined,
        exampleTranslation: rawExampleVi ? String(rawExampleVi).trim().slice(0, 500) || undefined : undefined,
        ipa: parsedIpa.ipa?.slice(0, 80) ?? undefined,
        ipaUs: parsedIpa.ipaUs?.slice(0, 80) ?? undefined,
        partOfSpeech,
        collocations: Array.isArray(o.collocations) ? o.collocations.map(String) : undefined,
        synonyms: Array.isArray(o.synonyms) ? o.synonyms.map(String) : undefined,
      });
    });
    return { cards, errors };
  }

  const delimiter = format === "tsv" ? "\t" : ",";
  const records = splitCsvRecords(cleanRaw, delimiter);

  if (records.length === 0) {
    return {
      cards: [],
      errors: [isVi ? "Hãy dán ít nhất một dòng thẻ từ vựng." : "Paste at least one flashcard row."],
    };
  }

  // Detect optional header row (and map header column positions when recognized)
  const firstCols = records[0].map((h) => stripBom(h).trim().toLowerCase());
  const mappedHeader = firstCols.map((cell) => HEADER_COLUMN_MAP[cell] ?? null);
  const hasMappedHeader =
    firstCols.length >= 2 &&
    mappedHeader.every((k) => k !== null) &&
    mappedHeader.includes("term") &&
    mappedHeader.includes("definition");
  const hasLegacyHeader =
    firstCols[0] === "term" &&
    (firstCols[1] === "definition" || firstCols[1] === "meaning");
  const hasHeader = hasMappedHeader || hasLegacyHeader;
  const startIdx = hasHeader ? 1 : 0;

  for (let i = startIdx; i < records.length; i++) {
    const cols = records[i];
    let rawTerm = "";
    let definition = "";
    let exampleSentence: string | undefined;
    let exampleTranslation: string | undefined;
    let rawIpa: string | undefined;
    let rawIpaUs: string | undefined;
    let explicitPos: string | undefined;

    if (hasMappedHeader) {
      mappedHeader.forEach((colKey, idx) => {
        const val = cols[idx]?.trim() ?? "";
        if (!val || !colKey) return;
        if (colKey === "term") rawTerm = val;
        else if (colKey === "definition") definition = val;
        else if (colKey === "exampleSentence") exampleSentence = val;
        else if (colKey === "exampleTranslation") exampleTranslation = val;
        else if (colKey === "partOfSpeech") explicitPos = val;
        else if (colKey === "ipa") rawIpa = val;
        else if (colKey === "ipaUs") rawIpaUs = val;
      });
    } else {
      rawTerm = cols[0]?.trim() ?? "";
      definition = cols[1]?.trim() ?? "";
      exampleSentence = cols[2]?.trim() || undefined;
      rawIpa = cols[3];
      explicitPos = cols[4];
      rawIpaUs = cols[5];
      exampleTranslation = cols[6]?.trim() || undefined;
    }

    if (!rawTerm || !definition) {
      errors.push(
        isVi
          ? `Dòng ${i + 1}: cần có cả từ vựng và nghĩa.`
          : `Line ${i + 1}: requires both term and definition.`,
      );
      continue;
    }
    const { term, partOfSpeech } = applyAutoPos(rawTerm, explicitPos, autoDetectPos);
    if (!term) {
      errors.push(
        isVi
          ? `Dòng ${i + 1}: cần có cả từ vựng và nghĩa.`
          : `Line ${i + 1}: requires both term and definition.`,
      );
      continue;
    }
    const parsedIpa = parseIpaInput(rawIpa, rawIpaUs);
    cards.push({
      term: term.slice(0, 120),
      definition: definition.slice(0, 600),
      exampleSentence: exampleSentence?.slice(0, 500) || undefined,
      exampleTranslation: exampleTranslation?.slice(0, 500) || undefined,
      ipa: parsedIpa.ipa?.slice(0, 80) ?? undefined,
      ipaUs: parsedIpa.ipaUs?.slice(0, 80) ?? undefined,
      partOfSpeech,
    });
  }

  return { cards, errors };
}

export type ImportColumnKey =
  | "term"
  | "definition"
  | "exampleSentence"
  | "exampleTranslation"
  | "partOfSpeech"
  | "ipa"
  | "ipaUs";

export interface DetectedImportFormat {
  sepChoice: "tab" | "comma" | "pipe";
  delimiter: string;
  colCount: number;
  columns: ImportColumnKey[];
  hasHeader: boolean;
}

export interface CustomDelimiterOptions {
  termSep: string;
  cardSep: string;
  exampleSep?: string;
  exampleTranslationSep?: string;
  columns?: ImportColumnKey[];
  autoDetectPos?: boolean;
  locale?: "en" | "vi";
}

const HEADER_COLUMN_MAP: Record<string, ImportColumnKey> = {
  term: "term",
  word: "term",
  vocabulary: "term",
  definition: "definition",
  meaning: "definition",
  translation: "definition",
  example: "exampleSentence",
  "example sentence": "exampleSentence",
  examplesentence: "exampleSentence",
  "vietnamese example": "exampleTranslation",
  "example translation": "exampleTranslation",
  exampletranslation: "exampleTranslation",
  "example vi": "exampleTranslation",
  pos: "partOfSpeech",
  "part of speech": "partOfSpeech",
  partofspeech: "partOfSpeech",
  ipa: "ipa",
  "ipa (uk)": "ipa",
  "ipa uk": "ipa",
  "ipa (us)": "ipaUs",
  "ipa us": "ipaUs",
  ipaus: "ipaUs",
};

/**
 * Inspects pasted text to auto-detect the most likely column delimiter (Tab, Pipe, or Comma)
 * and column layout (including matching header rows when present).
 */
export function detectImportFormat(raw: string): DetectedImportFormat | null {
  const cleaned = stripBom(raw).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const trimmedCheck = cleaned.trim();
  if (!trimmedCheck || trimmedCheck.startsWith("[") || trimmedCheck.startsWith("{")) return null;

  const lines = cleaned
    .split("\n")
    .map((l) => l.replace(/^[ \r]+|[ \r]+$/g, ""))
    .filter((l) => l.trim().length > 0)
    .slice(0, 12);
  if (lines.length === 0) return null;

  const candidates: Array<{ choice: "tab" | "pipe" | "comma"; sep: string; priority: number }> = [
    { choice: "tab", sep: "\t", priority: 3 },
    { choice: "pipe", sep: "|", priority: 2 },
    { choice: "comma", sep: ",", priority: 1 },
  ];

  let best: {
    choice: "tab" | "pipe" | "comma";
    sep: string;
    colCount: number;
    score: number;
  } | null = null;

  for (const cand of candidates) {
    const counts = lines.map((line) =>
      cand.sep === "," || cand.sep === "\t"
        ? splitCsvLine(line, cand.sep).length
        : line.split(cand.sep).length,
    );
    const valid = counts.filter((c) => c >= 2);
    if (valid.length === 0) continue;
    const ratio = valid.length / lines.length;
    if (ratio < 0.6) continue;

    // Mode / median column count (prefer most frequent count >= 2)
    const freq = new Map<number, number>();
    for (const c of valid) freq.set(c, (freq.get(c) ?? 0) + 1);
    let modeCount = valid[0];
    let modeFreq = 0;
    for (const [cnt, f] of freq.entries()) {
      if (f > modeFreq || (f === modeFreq && cnt > modeCount)) {
        modeCount = cnt;
        modeFreq = f;
      }
    }
    const consistency = modeFreq / lines.length;
    // Penalize commas slightly when lines have natural prose commas (inconsistent counts)
    const commaPenalty = cand.choice === "comma" && consistency < 0.8 ? -0.35 : 0;
    const score = ratio * 2 + consistency * 1.5 + cand.priority * 0.25 + commaPenalty;
    if (!best || score > best.score) {
      best = { choice: cand.choice, sep: cand.sep, colCount: modeCount, score };
    }
  }

  if (!best) return null;

  const firstCells =
    best.sep === "," || best.sep === "\t"
      ? splitCsvLine(lines[0], best.sep).map((c) => stripBom(c).trim().toLowerCase())
      : lines[0].split(best.sep).map((c) => stripBom(c).trim().toLowerCase());

  const mappedHeader = firstCells.map((cell) => HEADER_COLUMN_MAP[cell] ?? null);
  const headerMatches = mappedHeader.filter((k): k is ImportColumnKey => k !== null);
  const hasHeader =
    headerMatches.length >= 2 &&
    headerMatches.length === firstCells.length &&
    headerMatches.includes("term") &&
    headerMatches.includes("definition");

  let columns: ImportColumnKey[];
  if (hasHeader) {
    columns = Array.from(new Set(headerMatches));
  } else if (best.colCount >= 4) {
    columns = ["term", "definition", "exampleSentence", "exampleTranslation"];
  } else if (best.colCount === 3) {
    columns = ["term", "definition", "exampleSentence"];
  } else {
    columns = ["term", "definition"];
  }

  return {
    sepChoice: best.choice,
    delimiter: best.sep,
    colCount: columns.length,
    columns,
    hasHeader,
  };
}

/**
 * Unescapes common escape sequences (\n, \r, \t) typed by users into custom delimiter fields.
 */
export function unescapeDelimiter(input: string): string {
  return input
    .replace(/\\r\\n/g, "\r\n")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t");
}

/**
 * Knowt / Quizlet-style custom-delimiter parser.
 * Splits cards by `cardSep`, then splits each card by `termSep`.
 * Supports an optional `exampleSep` separating an example sentence from either
 * the term (`Term | Example <termSep> Definition`) or the definition (`Term <termSep> Definition | Example`).
 * Automatically deduces parenthetical parts of speech like `wood (noun)` when no explicit POS is given.
 */
export function parseCustomFlashcards(
  raw: string,
  options: CustomDelimiterOptions,
): FlashcardImportResult {
  const errors: string[] = [];
  const cards: ImportedFlashcard[] = [];
  const isVi = options.locale === "vi";

  const termSep = unescapeDelimiter(options.termSep);
  const cardSep = unescapeDelimiter(options.cardSep);
  const exampleSep = options.exampleSep ? unescapeDelimiter(options.exampleSep) : "";
  const exampleTranslationSep = options.exampleTranslationSep
    ? unescapeDelimiter(options.exampleTranslationSep)
    : "";
  const autoDetectPos = options.autoDetectPos !== false;
  const normalizedColumns: ImportColumnKey[] | null =
    options.columns &&
    options.columns.includes("term") &&
    options.columns.includes("definition")
      ? Array.from(new Set(options.columns))
      : null;
  const sameExampleSep = Boolean(exampleSep) && exampleSep === termSep;
  const sameTranslationAsTerm =
    Boolean(exampleTranslationSep) && exampleTranslationSep === termSep;

  const cleanedRaw = stripBom(raw).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const normalized =
    termSep === "\t" ? cleanedRaw.replace(/^\n+|\n+$/g, "") : cleanedRaw.trim();
  if (!normalized.trim()) {
    return { cards: [], errors: [] };
  }
  if (!termSep) {
    return {
      cards: [],
      errors: [
        isVi
          ? "Hãy chọn hoặc nhập ký tự phân tách giữa từ vựng và nghĩa."
          : "Choose or enter a delimiter between term and definition.",
      ],
    };
  }
  if (!cardSep) {
    return {
      cards: [],
      errors: [
        isVi
          ? "Hãy chọn hoặc nhập ký tự phân tách giữa các thẻ."
          : "Choose or enter a delimiter between cards.",
      ],
    };
  }

  const stripChunkEdges = (s: string): string =>
    termSep === "\t" ? s.replace(/^[ \r\n]+|[ \r\n]+$/g, "") : s.trim();

  const chunks = normalized
    .split(cardSep)
    .map(stripChunkEdges)
    .filter((c) => c.trim().length > 0);

  if (chunks.length === 0) {
    return { cards: [], errors: [] };
  }

  // Detect optional header row on first chunk
  let startIdx = 0;
  const firstCols =
    termSep === "," || termSep === "\t"
      ? splitCsvLine(chunks[0], termSep).map((c) => stripBom(c).trim())
      : chunks[0].split(termSep).map((s) => stripBom(s).trim());
  const h0 = firstCols[0]?.toLowerCase();
  const h1 = firstCols[1]?.toLowerCase();
  const h2 = firstCols[2]?.toLowerCase();
  const h3 = firstCols[3]?.toLowerCase();
  if (
    normalizedColumns &&
    firstCols.length >= 2 &&
    firstCols.slice(0, normalizedColumns.length).every((cell) => cell.toLowerCase() in HEADER_COLUMN_MAP)
  ) {
    startIdx = 1;
  } else if (
    h0 === "term" &&
    (h1 === "definition" ||
      h1 === "meaning" ||
      ((h1 === "example" || h1 === "example sentence") &&
        (h2 === "definition" ||
          h2 === "meaning" ||
          h3 === "definition" ||
          h3 === "meaning")))
  ) {
    startIdx = 1;
  }

  for (let i = startIdx; i < chunks.length; i++) {
    const chunk = chunks[i];
    let rawTerm = "";
    let definition = "";
    let exampleSentence: string | undefined;
    let exampleTranslation: string | undefined;
    let ipa: string | undefined;
    let ipaUs: string | undefined;
    let explicitPos: string | undefined;

    if (normalizedColumns) {
      const rawParts =
        termSep === "," || termSep === "\t"
          ? splitCsvLine(chunk, termSep)
          : chunk.split(termSep).map((c) => c.trim());

      if (rawParts.length < 2) {
        errors.push(
          isVi
            ? `Thẻ ${i + 1}: thiếu ký tự phân tách "${options.termSep}".`
            : `Card ${i + 1}: missing "${options.termSep}" separator.`,
        );
        continue;
      }

      // If a row has more separators than configured columns, fold the excess into the last column
      const parts =
        rawParts.length > normalizedColumns.length
          ? [
              ...rawParts.slice(0, normalizedColumns.length - 1),
              rawParts.slice(normalizedColumns.length - 1).join(termSep).trim(),
            ]
          : rawParts;

      // If a row omits trailing optional columns (e.g. a card without a Vietnamese example
      // or trailing exampleSentence), drop optional columns right-to-left first so positional
      // alignment of all preceding columns is preserved.
      const OPTIONAL_COLS = new Set<ImportColumnKey>([
        "ipaUs",
        "ipa",
        "partOfSpeech",
        "exampleTranslation",
        "exampleSentence",
      ]);
      const activeCols = [...normalizedColumns];
      if (parts.length < activeCols.length) {
        for (let idx = activeCols.length - 1; idx >= 0 && parts.length < activeCols.length; idx--) {
          if (OPTIONAL_COLS.has(activeCols[idx])) {
            activeCols.splice(idx, 1);
          }
        }
      }

      let rawIpa: string | undefined;
      let rawIpaUs: string | undefined;
      activeCols.forEach((colKey, idx) => {
        const val = parts[idx]?.trim() ?? "";
        if (!val) return;
        if (colKey === "term") rawTerm = val;
        else if (colKey === "definition") definition = val;
        else if (colKey === "exampleSentence") exampleSentence = val;
        else if (colKey === "exampleTranslation") exampleTranslation = val;
        else if (colKey === "partOfSpeech") explicitPos = val;
        else if (colKey === "ipa") rawIpa = val;
        else if (colKey === "ipaUs") rawIpaUs = val;
      });
      if (rawIpa || rawIpaUs) {
        const parsedIpa = parseIpaInput(rawIpa, rawIpaUs);
        ipa = parsedIpa.ipa?.slice(0, 80) ?? undefined;
        ipaUs = parsedIpa.ipaUs?.slice(0, 80) ?? undefined;
      }
    } else if (termSep === "," && exampleSep && !sameExampleSep) {
      // When a dedicated example separator is configured with comma-separated cards,
      // split only on the first unquoted comma so commas inside definitions/examples stay intact.
      const split = splitFirstCsvField(chunk, ",");
      if (!split) {
        errors.push(
          isVi
            ? `Thẻ ${i + 1}: thiếu ký tự phân tách "${options.termSep}".`
            : `Card ${i + 1}: missing "${options.termSep}" separator.`,
        );
        continue;
      }
      rawTerm = split[0];
      definition = unquoteCsvField(split[1]);
    } else if (termSep === "," || termSep === "\t") {
      const cols = splitCsvLine(chunk, termSep);
      rawTerm = cols[0]?.trim() ?? "";
      if (sameExampleSep && sameTranslationAsTerm && cols.length >= 4) {
        // Term <sep> Example <sep> Vietnamese example <sep> Definition
        exampleSentence = cols[1]?.trim() || undefined;
        exampleTranslation = cols[2]?.trim() || undefined;
        definition = cols[3]?.trim() ?? "";
      } else if (sameExampleSep && cols.length >= 3) {
        // Explicit example divider matches term divider: Term <sep> Example <sep> Definition
        exampleSentence = cols[1]?.trim() || undefined;
        definition = cols[2]?.trim() ?? "";
      } else {
        definition = cols[1]?.trim() ?? "";
        exampleSentence = cols[2]?.trim() || undefined;
        exampleTranslation = cols[6]?.trim() || undefined;
      }
      const parsedIpa = parseIpaInput(cols[3], cols[5]);
      ipa = parsedIpa.ipa?.slice(0, 80) ?? undefined;
      ipaUs = parsedIpa.ipaUs?.slice(0, 80) ?? undefined;
      explicitPos = cols[4]?.trim() || undefined;
    } else {
      const sepIdx = chunk.indexOf(termSep);
      if (sepIdx === -1) {
        errors.push(
          isVi
            ? `Thẻ ${i + 1}: thiếu ký tự phân tách "${options.termSep}".`
            : `Card ${i + 1}: missing "${options.termSep}" separator.`,
        );
        continue;
      }
      rawTerm = chunk.slice(0, sepIdx).trim();
      const rest = chunk.slice(sepIdx + termSep.length);
      if (sameExampleSep) {
        const secondSepIdx = rest.indexOf(termSep);
        if (secondSepIdx !== -1) {
          const part1 = rest.slice(0, secondSepIdx).trim();
          const afterSecond = rest.slice(secondSepIdx + termSep.length);
          const thirdSepIdx = sameTranslationAsTerm ? afterSecond.indexOf(termSep) : -1;
          if (thirdSepIdx !== -1) {
            // Term <sep> Example <sep> Vietnamese example <sep> Definition
            exampleSentence = part1 || undefined;
            exampleTranslation = afterSecond.slice(0, thirdSepIdx).trim() || undefined;
            definition = afterSecond.slice(thirdSepIdx + termSep.length).trim();
          } else {
            // Term <sep> Example <sep> Definition
            exampleSentence = part1 || undefined;
            definition = afterSecond.trim();
          }
        } else {
          // Fallback when a row omits the example: Term <sep> Definition
          definition = rest.trim();
        }
      } else {
        definition = rest.trim();
      }
    }

    // Apply dedicated example separator if configured and distinct from termSep (legacy mode)
    if (!normalizedColumns && exampleSep && !sameExampleSep) {
      const termExIdx = rawTerm.indexOf(exampleSep);
      if (termExIdx !== -1) {
        const extractedExample = rawTerm.slice(termExIdx + exampleSep.length).trim();
        rawTerm = rawTerm.slice(0, termExIdx).trim();
        if (extractedExample && !exampleSentence) {
          exampleSentence = termSep === "," ? unquoteCsvField(extractedExample) : extractedExample;
        }
        if (termSep === ",") rawTerm = unquoteCsvField(rawTerm);
      } else if (!exampleSentence) {
        const defExIdx = definition.indexOf(exampleSep);
        if (defExIdx !== -1) {
          const extractedExample = definition.slice(defExIdx + exampleSep.length).trim();
          definition = definition.slice(0, defExIdx).trim();
          if (termSep === ",") definition = unquoteCsvField(definition);
          if (extractedExample) {
            exampleSentence = termSep === "," ? unquoteCsvField(extractedExample) : extractedExample;
          }
        }
      }
    }

    // Apply example translation separator inside the extracted example sentence (legacy mode)
    if (!normalizedColumns && exampleTranslationSep && exampleSentence && !exampleTranslation) {
      const viIdx = exampleSentence.indexOf(exampleTranslationSep);
      if (viIdx !== -1) {
        const enPart = exampleSentence.slice(0, viIdx).trim();
        const viPart = exampleSentence.slice(viIdx + exampleTranslationSep.length).trim();
        exampleSentence = enPart || undefined;
        exampleTranslation = viPart || undefined;
      }
    }

    if (!rawTerm || !definition) {
      errors.push(
        isVi
          ? `Thẻ ${i + 1}: cần có cả từ vựng và nghĩa.`
          : `Card ${i + 1}: requires both term and definition.`,
      );
      continue;
    }

    const { term, partOfSpeech } = applyAutoPos(rawTerm, explicitPos, autoDetectPos);
    if (!term) {
      errors.push(
        isVi
          ? `Thẻ ${i + 1}: cần có cả từ vựng và nghĩa.`
          : `Card ${i + 1}: requires both term and definition.`,
      );
      continue;
    }

    cards.push({
      term: term.slice(0, 120),
      definition: definition.slice(0, 600),
      exampleSentence: exampleSentence ? exampleSentence.slice(0, 500) : undefined,
      exampleTranslation: exampleTranslation ? exampleTranslation.slice(0, 500) : undefined,
      ipa,
      ipaUs,
      partOfSpeech,
    });
  }

  return { cards, errors };
}

export const SAMPLE_FLASHCARD_TSV = `evapotranspiration\tThe process by which water moves from land and plants to the atmosphere as vapour.\tUrban evapotranspiration cools surrounding streets in summer.\t/ɪˌvæp.əʊ.træn.spɪˈreɪ.ʃən/\tnoun\t/ɪˌvæp.oʊ.træn.spəˈreɪ.ʃən/
mitigate (verb)\tTo make something less severe, serious, or painful.\tGreen roofs help mitigate urban heatwaves.\t/ˈmɪt.ɪ.ɡeɪt/\t\t/ˈmɪt̬.ə.ɡeɪt/
obsolescence (noun)\tThe process of becoming outdated and no longer used.\tRapid automation accelerates skill obsolescence.\t/ˌɒb.səˈles.əns/\t\t/ˌɑːb.səˈles.əns/`;

export const SAMPLE_FLASHCARD_CSV = `term,definition,exampleSentence,ipa,partOfSpeech,ipaUs
resilient,"Able to recover quickly from difficulties or change.","Cities need resilient drainage infrastructure.",/rɪˈzɪl.jənt/,adjective,/rɪˈzɪl.jənt/
equity,"Fairness and impartiality in treatment or opportunity.","Urban forestry plans should prioritize social equity.",/ˈek.wɪ.ti/,noun,/ˈek.wə.t̬i/`;

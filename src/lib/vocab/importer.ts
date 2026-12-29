import { parseIpaInput } from "./ipa";
import { extractPartOfSpeechFromTerm } from "./pos-parser";

export interface ImportedFlashcard {
  term: string;
  definition: string;
  exampleSentence?: string;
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
      cols.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function applyAutoPos(rawTerm: string, explicitPos?: string): {
  term: string;
  partOfSpeech?: string;
} {
  const cleanExplicit = explicitPos?.trim() || undefined;
  if (cleanExplicit) {
    return { term: rawTerm.trim(), partOfSpeech: cleanExplicit.slice(0, 32) };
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
): FlashcardImportResult {
  const errors: string[] = [];
  const cards: ImportedFlashcard[] = [];

  if (format === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      return { cards: [], errors: [`Invalid JSON: ${e instanceof Error ? e.message : "parse error"}`] };
    }
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { cards?: unknown[] }).cards)
        ? (parsed as { cards: unknown[] }).cards
        : null;
    if (!list) {
      return { cards: [], errors: ["JSON must be an array of cards or { cards: [...] }."] };
    }
    list.forEach((item, idx) => {
      if (!item || typeof item !== "object") {
        errors.push(`Item ${idx + 1}: must be an object.`);
        return;
      }
      const o = item as Record<string, unknown>;
      const rawTerm = String(o.term ?? "").trim();
      const definition = String(o.definition ?? "").trim();
      if (!rawTerm || !definition) {
        errors.push(`Item ${idx + 1}: both 'term' and 'definition' are required.`);
        return;
      }
      const { term, partOfSpeech } = applyAutoPos(
        rawTerm,
        o.partOfSpeech ? String(o.partOfSpeech) : undefined,
      );
      const parsedIpa = parseIpaInput(
        o.ipa ? String(o.ipa) : undefined,
        o.ipaUs ? String(o.ipaUs) : undefined,
      );
      cards.push({
        term: term.slice(0, 120),
        definition: definition.slice(0, 600),
        exampleSentence: o.exampleSentence ? String(o.exampleSentence).trim().slice(0, 500) : undefined,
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
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { cards: [], errors: ["Paste at least one flashcard row."] };
  }

  // Detect optional header row
  const firstCols = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());
  const hasHeader =
    firstCols[0] === "term" &&
    (firstCols[1] === "definition" || firstCols[1] === "meaning");
  const startIdx = hasHeader ? 1 : 0;

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const rawTerm = cols[0]?.trim() ?? "";
    const definition = cols[1]?.trim() ?? "";
    if (!rawTerm || !definition) {
      errors.push(`Line ${i + 1}: requires both term and definition.`);
      continue;
    }
    const { term, partOfSpeech } = applyAutoPos(rawTerm, cols[4]);
    const parsedIpa = parseIpaInput(cols[3], cols[5]);
    cards.push({
      term: term.slice(0, 120),
      definition: definition.slice(0, 600),
      exampleSentence: cols[2]?.trim().slice(0, 500) || undefined,
      ipa: parsedIpa.ipa?.slice(0, 80) ?? undefined,
      ipaUs: parsedIpa.ipaUs?.slice(0, 80) ?? undefined,
      partOfSpeech,
    });
  }

  return { cards, errors };
}

export interface CustomDelimiterOptions {
  termSep: string;
  cardSep: string;
  exampleSep?: string;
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

  const termSep = unescapeDelimiter(options.termSep);
  const cardSep = unescapeDelimiter(options.cardSep);
  const exampleSep = options.exampleSep ? unescapeDelimiter(options.exampleSep) : "";

  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return { cards: [], errors: [] };
  }
  if (!termSep) {
    return { cards: [], errors: ["Choose or enter a delimiter between term and definition."] };
  }
  if (!cardSep) {
    return { cards: [], errors: ["Choose or enter a delimiter between cards."] };
  }

  const chunks = normalized
    .split(cardSep)
    .map((c) => c.trim())
    .filter(Boolean);

  if (chunks.length === 0) {
    return { cards: [], errors: [] };
  }

  // Detect optional header row on first chunk
  let startIdx = 0;
  const firstCols =
    termSep === "," || termSep === "\t"
      ? splitCsvLine(chunks[0], termSep)
      : chunks[0].split(termSep).map((s) => s.trim());
  if (
    firstCols[0]?.toLowerCase() === "term" &&
    (firstCols[1]?.toLowerCase() === "definition" || firstCols[1]?.toLowerCase() === "meaning")
  ) {
    startIdx = 1;
  }

  for (let i = startIdx; i < chunks.length; i++) {
    const chunk = chunks[i];
    let rawTerm = "";
    let definition = "";
    let exampleSentence: string | undefined;
    let ipa: string | undefined;
    let ipaUs: string | undefined;
    let explicitPos: string | undefined;

    if (termSep === "," && exampleSep && exampleSep !== termSep) {
      // When a dedicated example separator is configured with comma-separated cards,
      // split only on the first unquoted comma so commas inside definitions/examples stay intact.
      const split = splitFirstCsvField(chunk, ",");
      if (!split) {
        errors.push(`Card ${i + 1}: missing "${options.termSep}" separator.`);
        continue;
      }
      rawTerm = split[0];
      definition = unquoteCsvField(split[1]);
    } else if (termSep === "," || termSep === "\t") {
      const cols = splitCsvLine(chunk, termSep);
      rawTerm = cols[0]?.trim() ?? "";
      definition = cols[1]?.trim() ?? "";
      exampleSentence = cols[2]?.trim() || undefined;
      const parsedIpa = parseIpaInput(cols[3], cols[5]);
      ipa = parsedIpa.ipa?.slice(0, 80) ?? undefined;
      ipaUs = parsedIpa.ipaUs?.slice(0, 80) ?? undefined;
      explicitPos = cols[4]?.trim() || undefined;
    } else {
      const sepIdx = chunk.indexOf(termSep);
      if (sepIdx === -1) {
        errors.push(`Card ${i + 1}: missing "${options.termSep}" separator.`);
        continue;
      }
      rawTerm = chunk.slice(0, sepIdx).trim();
      definition = chunk.slice(sepIdx + termSep.length).trim();
    }

    // Apply dedicated example separator if configured and distinct from termSep
    if (exampleSep && exampleSep !== termSep) {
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

    if (!rawTerm || !definition) {
      errors.push(`Card ${i + 1}: requires both term and definition.`);
      continue;
    }

    const { term, partOfSpeech } = applyAutoPos(rawTerm, explicitPos);
    if (!term) {
      errors.push(`Card ${i + 1}: requires both term and definition.`);
      continue;
    }

    cards.push({
      term: term.slice(0, 120),
      definition: definition.slice(0, 600),
      exampleSentence: exampleSentence ? exampleSentence.slice(0, 500) : undefined,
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

import { parseIpaInput } from "./ipa";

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
      const term = String(o.term ?? "").trim();
      const definition = String(o.definition ?? "").trim();
      if (!term || !definition) {
        errors.push(`Item ${idx + 1}: both 'term' and 'definition' are required.`);
        return;
      }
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
        partOfSpeech: o.partOfSpeech ? String(o.partOfSpeech).trim().slice(0, 32) : undefined,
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
    const term = cols[0]?.trim() ?? "";
    const definition = cols[1]?.trim() ?? "";
    if (!term || !definition) {
      errors.push(`Line ${i + 1}: requires both term and definition.`);
      continue;
    }
    const parsedIpa = parseIpaInput(cols[3], cols[5]);
    cards.push({
      term: term.slice(0, 120),
      definition: definition.slice(0, 600),
      exampleSentence: cols[2]?.trim() || undefined,
      ipa: parsedIpa.ipa?.slice(0, 80) ?? undefined,
      ipaUs: parsedIpa.ipaUs?.slice(0, 80) ?? undefined,
      partOfSpeech: cols[4]?.trim() || undefined,
    });
  }

  return { cards, errors };
}

export interface CustomDelimiterOptions {
  termSep: string;
  cardSep: string;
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
 * Preserves optional extra columns (example, UK IPA, POS, US IPA) when using tab/comma CSV exports.
 */
export function parseCustomFlashcards(
  raw: string,
  options: CustomDelimiterOptions,
): FlashcardImportResult {
  const errors: string[] = [];
  const cards: ImportedFlashcard[] = [];

  const termSep = unescapeDelimiter(options.termSep);
  const cardSep = unescapeDelimiter(options.cardSep);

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
    let term = "";
    let definition = "";
    let exampleSentence: string | undefined;
    let ipa: string | undefined;
    let ipaUs: string | undefined;
    let partOfSpeech: string | undefined;

    if (termSep === "," || termSep === "\t") {
      const cols = splitCsvLine(chunk, termSep);
      term = cols[0]?.trim() ?? "";
      definition = cols[1]?.trim() ?? "";
      exampleSentence = cols[2]?.trim() || undefined;
      const parsedIpa = parseIpaInput(cols[3], cols[5]);
      ipa = parsedIpa.ipa?.slice(0, 80) ?? undefined;
      ipaUs = parsedIpa.ipaUs?.slice(0, 80) ?? undefined;
      partOfSpeech = cols[4]?.trim() || undefined;
    } else {
      const sepIdx = chunk.indexOf(termSep);
      if (sepIdx === -1) {
        errors.push(`Card ${i + 1}: missing "${options.termSep}" separator.`);
        continue;
      }
      term = chunk.slice(0, sepIdx).trim();
      definition = chunk.slice(sepIdx + termSep.length).trim();
    }

    if (!term || !definition) {
      errors.push(`Card ${i + 1}: requires both term and definition.`);
      continue;
    }
    cards.push({
      term: term.slice(0, 120),
      definition: definition.slice(0, 600),
      exampleSentence,
      ipa,
      ipaUs,
      partOfSpeech,
    });
  }

  return { cards, errors };
}

export const SAMPLE_FLASHCARD_TSV = `evapotranspiration\tThe process by which water moves from land and plants to the atmosphere as vapour.\tUrban evapotranspiration cools surrounding streets in summer.\t/ɪˌvæp.əʊ.træn.spɪˈreɪ.ʃən/\tnoun\t/ɪˌvæp.oʊ.træn.spəˈreɪ.ʃən/
mitigate\tTo make something less severe, serious, or painful.\tGreen roofs help mitigate urban heatwaves.\t/ˈmɪt.ɪ.ɡeɪt/\tverb\t/ˈmɪt̬.ə.ɡeɪt/
obsolescence\tThe process of becoming outdated and no longer used.\tRapid automation accelerates skill obsolescence.\t/ˌɒb.səˈles.əns/\tnoun\t/ˌɑːb.səˈles.əns/`;

export const SAMPLE_FLASHCARD_CSV = `term,definition,exampleSentence,ipa,partOfSpeech,ipaUs
resilient,"Able to recover quickly from difficulties or change.","Cities need resilient drainage infrastructure.",/rɪˈzɪl.jənt/,adjective,/rɪˈzɪl.jənt/
equity,"Fairness and impartiality in treatment or opportunity.","Urban forestry plans should prioritize social equity.",/ˈek.wɪ.ti/,noun,/ˈek.wə.t̬i/`;

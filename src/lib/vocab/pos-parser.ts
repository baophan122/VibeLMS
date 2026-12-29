const POS_ALIAS_MAP: Record<string, string> = {
  n: "noun",
  noun: "noun",
  nouns: "noun",
  v: "verb",
  vb: "verb",
  verb: "verb",
  verbs: "verb",
  vi: "verb",
  vt: "verb",
  adj: "adjective",
  adjective: "adjective",
  adjectives: "adjective",
  adv: "adverb",
  adverb: "adverb",
  adverbs: "adverb",
  prep: "preposition",
  preposition: "preposition",
  conj: "conjunction",
  conjunction: "conjunction",
  pron: "pronoun",
  pronoun: "pronoun",
  det: "determiner",
  determiner: "determiner",
  art: "article",
  article: "article",
  interj: "interjection",
  excl: "interjection",
  interjection: "interjection",
  phr: "phrase",
  phrase: "phrase",
  "phr v": "phrasal verb",
  phrv: "phrasal verb",
  pv: "phrasal verb",
  "phrasal verb": "phrasal verb",
  idiom: "idiom",
  idm: "idiom",
  collocation: "collocation",
  colloc: "collocation",
  expr: "expression",
  expression: "expression",
  aux: "auxiliary verb",
  modal: "modal verb",
};

function normalizeSinglePosToken(token: string): string | null {
  const cleaned = token
    .toLowerCase()
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  return POS_ALIAS_MAP[cleaned] ?? null;
}

/**
 * Normalizes a parenthetical text like "noun", "v.", "adj/adv", "phr. v."
 * into a clean English part-of-speech label, or returns null if it is not a POS tag.
 */
export function normalizePartOfSpeechTag(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 32) return null;

  const direct = normalizeSinglePosToken(trimmed);
  if (direct) return direct;

  // Support compound tags such as "n/v", "n, v", "adj & adv"
  const parts = trimmed
    .split(/\s*(?:\/|,|&|\band\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return null;

  const normalized: string[] = [];
  for (const part of parts) {
    const mapped = normalizeSinglePosToken(part);
    if (!mapped) return null;
    if (!normalized.includes(mapped)) normalized.push(mapped);
  }
  return normalized.length > 0 ? normalized.join(" / ") : null;
}

/**
 * Detects a trailing part-of-speech tag in parentheses or brackets, e.g.
 * "wood (noun)" -> { term: "wood", partOfSpeech: "noun", extracted: true }
 * "Wood (danh từ)" -> { term: "Wood", partOfSpeech: "danh từ", extracted: true }.
 * Known English shorthand (v., adj, phr. v., n/v) is normalized; any other
 * parenthetical label (including Vietnamese or custom POS labels) is preserved verbatim.
 */
export function extractPartOfSpeechFromTerm(rawTerm: string): {
  term: string;
  partOfSpeech: string | null;
  extracted: boolean;
} {
  const trimmed = rawTerm.trim();
  if (!trimmed) return { term: "", partOfSpeech: null, extracted: false };

  const match = trimmed.match(/^(.*?)\s*(?:\(([^()]{1,32})\)|\[([^\[\]]{1,32})\])\s*$/);
  if (!match) {
    return { term: trimmed, partOfSpeech: null, extracted: false };
  }

  const baseTerm = match[1].trim();
  const tagCandidate = (match[2] ?? match[3] ?? "").trim();
  if (!baseTerm || !tagCandidate) {
    return { term: trimmed, partOfSpeech: null, extracted: false };
  }

  const normalizedPos = normalizePartOfSpeechTag(tagCandidate);
  return {
    term: baseTerm,
    partOfSpeech: normalizedPos ?? tagCandidate,
    extracted: true,
  };
}

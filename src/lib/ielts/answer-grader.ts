export const OBJECTIVE_QUESTION_TYPES = new Set([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE_NOT_GIVEN",
  "YES_NO_NOT_GIVEN",
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
]);

export const MANUAL_QUESTION_TYPES = new Set(["FREE_WRITING", "SPEAKING_AUDIO", "FILE_UPLOAD"]);

const UK_US_SPELLING_PAIRS: readonly (readonly [string, string])[] = [
  ["colour", "color"],
  ["colours", "colors"],
  ["coloured", "colored"],
  ["colourful", "colorful"],
  ["favour", "favor"],
  ["favours", "favors"],
  ["favoured", "favored"],
  ["favourite", "favorite"],
  ["favourites", "favorites"],
  ["honour", "honor"],
  ["honours", "honors"],
  ["honoured", "honored"],
  ["labour", "labor"],
  ["labours", "labors"],
  ["neighbour", "neighbor"],
  ["neighbours", "neighbors"],
  ["neighbourhood", "neighborhood"],
  ["neighbourhoods", "neighborhoods"],
  ["harbour", "harbor"],
  ["harbours", "harbors"],
  ["odour", "odor"],
  ["odours", "odors"],
  ["vigour", "vigor"],
  ["endeavour", "endeavor"],
  ["endeavours", "endeavors"],
  ["centre", "center"],
  ["centres", "centers"],
  ["centred", "centered"],
  ["theatre", "theater"],
  ["theatres", "theaters"],
  ["metre", "meter"],
  ["metres", "meters"],
  ["kilometre", "kilometer"],
  ["kilometres", "kilometers"],
  ["centimetre", "centimeter"],
  ["centimetres", "centimeters"],
  ["millimetre", "millimeter"],
  ["millimetres", "millimeters"],
  ["litre", "liter"],
  ["litres", "liters"],
  ["millilitre", "milliliter"],
  ["millilitres", "milliliters"],
  ["fibre", "fiber"],
  ["fibres", "fibers"],
  ["calibre", "caliber"],
  ["analyse", "analyze"],
  ["analysed", "analyzed"],
  ["analysing", "analyzing"],
  ["organise", "organize"],
  ["organised", "organized"],
  ["organising", "organizing"],
  ["realise", "realize"],
  ["realised", "realized"],
  ["realising", "realizing"],
  ["recognise", "recognize"],
  ["recognised", "recognized"],
  ["recognising", "recognizing"],
  ["apologise", "apologize"],
  ["apologised", "apologized"],
  ["apologising", "apologizing"],
  ["criticise", "criticize"],
  ["criticised", "criticized"],
  ["criticising", "criticizing"],
  ["minimise", "minimize"],
  ["minimised", "minimized"],
  ["minimising", "minimizing"],
  ["maximise", "maximize"],
  ["maximised", "maximized"],
  ["maximising", "maximizing"],
  ["summarise", "summarize"],
  ["summarised", "summarized"],
  ["summarising", "summarizing"],
  ["categorise", "categorize"],
  ["categorised", "categorized"],
  ["prioritise", "prioritize"],
  ["prioritised", "prioritized"],
  ["standardise", "standardize"],
  ["standardised", "standardized"],
  ["characterise", "characterize"],
  ["characterised", "characterized"],
  ["customise", "customize"],
  ["customised", "customized"],
  ["memorise", "memorize"],
  ["memorised", "memorized"],
  ["optimise", "optimize"],
  ["optimised", "optimized"],
  ["industrialised", "industrialized"],
  ["commercialised", "commercialized"],
  ["travelling", "traveling"],
  ["travelled", "traveled"],
  ["traveller", "traveler"],
  ["travellers", "travelers"],
  ["cancelled", "canceled"],
  ["cancelling", "canceling"],
  ["labelled", "labeled"],
  ["labelling", "labeling"],
  ["modelling", "modeling"],
  ["modelled", "modeled"],
  ["signalling", "signaling"],
  ["signalled", "signaled"],
  ["fuelled", "fueled"],
  ["fuelling", "fueling"],
  ["levelled", "leveled"],
  ["totalled", "totaled"],
  ["counsellor", "counselor"],
  ["counsellors", "counselors"],
  ["councillor", "councilor"],
  ["councillors", "councilors"],
  ["marvellous", "marvelous"],
  ["programme", "program"],
  ["programmes", "programs"],
  ["catalogue", "catalog"],
  ["catalogues", "catalogs"],
  ["dialogue", "dialog"],
  ["dialogues", "dialogs"],
  ["defence", "defense"],
  ["defences", "defenses"],
  ["offence", "offense"],
  ["offences", "offenses"],
  ["licence", "license"],
  ["licences", "licenses"],
  ["practise", "practice"],
  ["practised", "practiced"],
  ["practising", "practicing"],
  ["behaviour", "behavior"],
  ["behaviours", "behaviors"],
  ["behavioural", "behavioral"],
  ["flavour", "flavor"],
  ["flavours", "flavors"],
  ["humour", "humor"],
  ["rumour", "rumor"],
  ["rumours", "rumors"],
  ["globalisation", "globalization"],
  ["urbanisation", "urbanization"],
  ["organisation", "organization"],
  ["organisations", "organizations"],
  ["modernisation", "modernization"],
  ["specialise", "specialize"],
  ["specialised", "specialized"],
  ["specialising", "specializing"],
  ["emphasise", "emphasize"],
  ["emphasised", "emphasized"],
  ["emphasising", "emphasizing"],
  ["utilise", "utilize"],
  ["utilised", "utilized"],
  ["utilising", "utilizing"],
  ["ageing", "aging"],
  ["judgement", "judgment"],
  ["judgements", "judgments"],
  ["acknowledgement", "acknowledgment"],
  ["acknowledgements", "acknowledgments"],
  ["enquiry", "inquiry"],
  ["enquiries", "inquiries"],
  ["grey", "gray"],
  ["fulfil", "fulfill"],
  ["fulfilment", "fulfillment"],
  ["enrol", "enroll"],
  ["enrolment", "enrollment"],
  ["enrolments", "enrollments"],
  ["instalment", "installment"],
  ["instalments", "installments"],
  ["skilful", "skillful"],
  ["cheque", "check"],
  ["cheques", "checks"],
  ["tyre", "tire"],
  ["tyres", "tires"],
  ["kerb", "curb"],
  ["jewellery", "jewelry"],
  ["pyjamas", "pajamas"],
  ["aluminium", "aluminum"],
  ["aeroplane", "airplane"],
  ["aeroplanes", "airplanes"],
  ["artefact", "artifact"],
  ["artefacts", "artifacts"],
  ["storey", "story"],
  ["storeys", "stories"],
  ["sceptical", "skeptical"],
  ["encyclopaedia", "encyclopedia"],
  ["paediatric", "pediatric"],
  ["aesthetic", "esthetic"],
  ["manoeuvre", "maneuver"],
  ["manoeuvres", "maneuvers"],
  ["woollen", "woolen"],
  ["plough", "plow"],
  ["mould", "mold"],
  ["draught", "draft"],
  ["sulphur", "sulfur"],
  ["cosy", "cozy"],
  ["yoghurt", "yogurt"],
  ["doughnut", "donut"],
  ["doughnuts", "donuts"],
  ["moustache", "mustache"],
  ["email", "e-mail"],
  ["emails", "e-mails"],
];

const SPELLING_CANONICAL_MAP = new Map<string, string>();
for (const [uk, us] of UK_US_SPELLING_PAIRS) {
  SPELLING_CANONICAL_MAP.set(uk, us);
  SPELLING_CANONICAL_MAP.set(us, us);
}

export function normalizeTextAnswer(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/\r\n/g, " ")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'`(\[]+|["'`)\]]+$/g, "")
    .replace(/^[.,;:!?]+|[.,;:!?]+$/g, "")
    .replace(/^["'`(\[]+|["'`)\]]+$/g, "")
    .trim()
    .toLowerCase();
}

function canonicalizeWordToken(word: string): string {
  const direct = SPELLING_CANONICAL_MAP.get(word);
  if (direct) return direct;
  if (word.endsWith("'s") && word.length > 2) {
    const stem = word.slice(0, -2);
    const mapped = SPELLING_CANONICAL_MAP.get(stem);
    if (mapped) return `${mapped}'s`;
  }
  if (word.includes("-")) {
    const parts = word.split("-").map((p) => SPELLING_CANONICAL_MAP.get(p) ?? p);
    return parts.join("-");
  }
  return word;
}

export function canonicalizeSpelling(normalized: string): string {
  return normalized
    .split(" ")
    .map((word) => canonicalizeWordToken(word))
    .join(" ");
}

/**
 * Normalizes punctuation/number/time/hyphen formatting for text-completion comparison:
 * - "9 a.m." / "9am" -> "9 am"
 * - "1,500" / "1,200,000" -> "1500" / "1200000"
 * - "Dr. Smith" -> "dr smith", "U.S.A." -> "usa", "U.K." -> "uk"
 * - "part-time" -> "part time"
 */
function normalizeForTextComparison(normalized: string): string {
  let out = normalized
    .replace(/\b([ap])\.m\.?(?=\s|$)/gi, "$1m")
    .replace(/(\d)(am|pm)\b/gi, "$1 $2")
    .replace(/\b(mr|mrs|ms|dr|st|mt|prof|vs|etc)\./gi, "$1")
    .replace(/\bu\.s\.a\.?\b/gi, "usa")
    .replace(/\bu\.s\.?\b/gi, "us")
    .replace(/\bu\.k\.?\b/gi, "uk");
  // Collapse thousand-separator commas inside numbers (e.g. 1,500 or 1,200,000)
  let prev = "";
  while (out !== prev) {
    prev = out;
    out = out.replace(/(\d),(\d{3})(?!\d)/g, "$1$2");
  }
  out = canonicalizeSpelling(out);
  // Treat hyphens and spaces equivalently ("part-time" == "part time", "e-mail" == "e mail")
  out = out.replace(/-/g, " ").replace(/\s+/g, " ").trim();
  return canonicalizeSpelling(out);
}

/**
 * Expands Cambridge IELTS optional parenthetical notation in answer keys:
 * - "(the) library" -> ["library", "the library"]
 * - "book(s)" -> ["book", "books"]
 * - "(19)84" -> ["84", "1984"]
 */
export function expandOptionalAcceptedAnswer(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.includes("(") || !trimmed.includes(")")) {
    return trimmed ? [trimmed] : [];
  }
  const matches: Array<{ index: number; length: number; inner: string }> = [];
  const re = /\(([^()]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(trimmed)) !== null && matches.length < 4) {
    matches.push({ index: m.index, length: m[0].length, inner: m[1] });
  }
  if (matches.length === 0) return [trimmed];

  const variants = new Set<string>();
  const combos = 1 << matches.length;
  for (let mask = 0; mask < combos; mask++) {
    let cursor = 0;
    let built = "";
    for (let i = 0; i < matches.length; i++) {
      const seg = matches[i];
      built += trimmed.slice(cursor, seg.index);
      if ((mask & (1 << i)) !== 0) {
        built += seg.inner;
      }
      cursor = seg.index + seg.length;
    }
    built += trimmed.slice(cursor);
    const collapsed = built.replace(/\s+/g, " ").trim();
    if (collapsed) variants.add(collapsed);
  }
  return Array.from(variants);
}

export function countWords(text: string | null | undefined): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export interface GradeableQuestion {
  type: string;
  points: number;
  maxWords?: number | null;
  acceptedAnswers: string[];
  options?: Array<{ key: string; label: string }> | null;
}

export interface StudentAnswerInput {
  responseText?: string | null;
  selectedOptions?: string[] | null;
}

export interface AutoGradeResult {
  isObjective: boolean;
  isCorrect: boolean | null;
  score: number | null;
  maxScore: number;
  reason?: string;
}

function canonicalizeVerdict(type: string, normalized: string): string {
  if (type === "TRUE_FALSE_NOT_GIVEN") {
    if (normalized === "t" || normalized === "true") return "true";
    if (normalized === "f" || normalized === "false") return "false";
    if (
      normalized === "ng" ||
      normalized === "n/g" ||
      normalized === "n.g" ||
      normalized === "not given" ||
      normalized === "not-given" ||
      normalized === "notgiven" ||
      normalized === "not_given"
    ) {
      return "not given";
    }
  } else if (type === "YES_NO_NOT_GIVEN") {
    if (normalized === "y" || normalized === "yes") return "yes";
    if (normalized === "n" || normalized === "no") return "no";
    if (
      normalized === "ng" ||
      normalized === "n/g" ||
      normalized === "n.g" ||
      normalized === "not given" ||
      normalized === "not-given" ||
      normalized === "notgiven" ||
      normalized === "not_given"
    ) {
      return "not given";
    }
  }
  return normalized;
}

export function gradeQuestionAnswer(
  question: GradeableQuestion,
  answer: StudentAnswerInput,
): AutoGradeResult {
  if (!OBJECTIVE_QUESTION_TYPES.has(question.type)) {
    return {
      isObjective: false,
      isCorrect: null,
      score: null,
      maxScore: question.points,
    };
  }

  const isSingleChoiceOrVerdict =
    question.type === "SINGLE_CHOICE" ||
    question.type === "TRUE_FALSE_NOT_GIVEN" ||
    question.type === "YES_NO_NOT_GIVEN" ||
    question.type === "MATCHING_HEADINGS" ||
    question.type === "MATCHING_INFO";

  const accepted =
    question.type === "MULTIPLE_CHOICE"
      ? question.acceptedAnswers
          .flatMap((a) => a.split(/[,;|]/))
          .map((a) => normalizeTextAnswer(a))
          .filter(Boolean)
      : isSingleChoiceOrVerdict
        ? question.acceptedAnswers
            .map((a) => canonicalizeVerdict(question.type, normalizeTextAnswer(a)))
            .filter(Boolean)
        : question.acceptedAnswers
            .flatMap((a) => expandOptionalAcceptedAnswer(a))
            .map((a) => normalizeTextAnswer(a))
            .filter(Boolean);
  if (accepted.length === 0) {
    return {
      isObjective: true,
      isCorrect: false,
      score: 0,
      maxScore: question.points,
      reason: "No answer key configured",
    };
  }

  if (question.type === "MULTIPLE_CHOICE") {
    const expectedSet = new Set(accepted);
    const chosen = (answer.selectedOptions ?? [])
      .map((s) => normalizeTextAnswer(s))
      .filter(Boolean);
    const chosenSet = new Set(chosen);
    if (chosenSet.size === 0) {
      return {
        isObjective: true,
        isCorrect: false,
        score: 0,
        maxScore: question.points,
        reason: "Unanswered",
      };
    }
    const isExactMatch =
      expectedSet.size === chosenSet.size && [...expectedSet].every((v) => chosenSet.has(v));
    if (isExactMatch) {
      return {
        isObjective: true,
        isCorrect: true,
        score: question.points,
        maxScore: question.points,
      };
    }
    if (expectedSet.size > 1 && question.points >= expectedSet.size) {
      const correctCount = [...chosenSet].filter((v) => expectedSet.has(v)).length;
      const excessCount = Math.max(0, chosenSet.size - expectedSet.size);
      const credited = Math.max(0, correctCount - excessCount);
      const partialScore =
        Math.round((credited / expectedSet.size) * question.points * 100) / 100;
      return {
        isObjective: true,
        isCorrect: false,
        score: partialScore,
        maxScore: question.points,
        reason: partialScore > 0 ? "Partially correct selection" : "Incorrect selection",
      };
    }
    return {
      isObjective: true,
      isCorrect: false,
      score: 0,
      maxScore: question.points,
      reason: "Incorrect selection",
    };
  }

  // Single-select choice types
  if (isSingleChoiceOrVerdict) {
    const raw =
      (answer.selectedOptions && answer.selectedOptions[0]) ?? answer.responseText ?? "";
    const normalized = canonicalizeVerdict(question.type, normalizeTextAnswer(raw));
    if (!normalized) {
      return {
        isObjective: true,
        isCorrect: false,
        score: 0,
        maxScore: question.points,
        reason: "Unanswered",
      };
    }
    const isMatch = accepted.includes(normalized);
    return {
      isObjective: true,
      isCorrect: isMatch,
      score: isMatch ? question.points : 0,
      maxScore: question.points,
      reason: isMatch ? undefined : "Incorrect answer",
    };
  }

  // Text completion / short answer / optional word-bank completion types
  const validOptions = (question.options ?? [])
    .map((o) => ({ key: (o.key ?? "").trim(), label: (o.label ?? "").trim() }))
    .filter((o) => o.key && o.label);
  const isOptionBackedCompletion = validOptions.length >= 2;

  const fallbackSelected =
    answer.selectedOptions && answer.selectedOptions.length > 0
      ? answer.selectedOptions[0]
      : "";
  const rawText = isOptionBackedCompletion
    ? (fallbackSelected && fallbackSelected.trim() ? fallbackSelected : (answer.responseText ?? ""))
    : (answer.responseText && answer.responseText.trim()
        ? answer.responseText
        : fallbackSelected);

  const normalized = normalizeTextAnswer(rawText);
  if (!normalized) {
    return {
      isObjective: true,
      isCorrect: false,
      score: 0,
      maxScore: question.points,
      reason: "Unanswered",
    };
  }

  const matchesAccepted = (candidate: string): boolean => {
    const canonical = canonicalizeSpelling(candidate);
    const comparable = normalizeForTextComparison(candidate);
    return accepted.some(
      (acc) =>
        acc === candidate ||
        canonicalizeSpelling(acc) === canonical ||
        normalizeForTextComparison(acc) === comparable,
    );
  };

  if (isOptionBackedCompletion) {
    const candidates = new Set<string>([normalized]);
    const normComp = normalizeForTextComparison(normalized);
    for (const opt of validOptions) {
      const optKey = normalizeTextAnswer(opt.key);
      const optLabel = normalizeTextAnswer(opt.label);
      if (optKey === normalized && optLabel) {
        candidates.add(optLabel);
      } else if (
        optLabel === normalized ||
        normalizeForTextComparison(optLabel) === normComp
      ) {
        if (optKey) candidates.add(optKey);
      }
    }
    const isMatch = Array.from(candidates).some((cand) => matchesAccepted(cand));
    return {
      isObjective: true,
      isCorrect: isMatch,
      score: isMatch ? question.points : 0,
      maxScore: question.points,
      reason: isMatch ? undefined : "Incorrect answer",
    };
  }

  const isMatch = matchesAccepted(normalized);

  // Check accepted-answer match BEFORE failing maxWords so valid "AND/OR A NUMBER" keys
  // such as "15 October" (1 number + 1 word with maxWords=1) are never falsely rejected.
  if (isMatch) {
    return {
      isObjective: true,
      isCorrect: true,
      score: question.points,
      maxScore: question.points,
    };
  }

  if (question.maxWords && question.maxWords > 0) {
    const words = countWords(normalized);
    if (words > question.maxWords) {
      return {
        isObjective: true,
        isCorrect: false,
        score: 0,
        maxScore: question.points,
        reason: `Exceeded word limit (${words}/${question.maxWords} words)`,
      };
    }
  }

  return {
    isObjective: true,
    isCorrect: false,
    score: 0,
    maxScore: question.points,
    reason: "Does not match accepted answer",
  };
}

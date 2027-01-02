export interface ClozePrompt {
  before: string;
  answer: string;
  after: string;
  foundInSentence: boolean;
}

const UNICODE_BOUNDARY_BEFORE = "(?<![\\p{L}\\p{N}])";
const UNICODE_BOUNDARY_AFTER = "(?![\\p{L}\\p{N}])";

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function maskSubsequentOccurrences(
  after: string,
  cleanTerm: string,
  matchedText: string,
): string {
  let masked = after.replace(
    new RegExp(
      `${UNICODE_BOUNDARY_BEFORE}${escapeRegExp(cleanTerm)}${UNICODE_BOUNDARY_AFTER}`,
      "giu",
    ),
    "_____",
  );
  if (matchedText.toLowerCase() !== cleanTerm.toLowerCase()) {
    masked = masked.replace(
      new RegExp(
        `${UNICODE_BOUNDARY_BEFORE}${escapeRegExp(matchedText)}${UNICODE_BOUNDARY_AFTER}`,
        "giu",
      ),
      "_____",
    );
  }
  return masked;
}

/**
 * Generates a fill-in-the-blank prompt from a card's example sentence.
 * Matches the full term (case-insensitive, Unicode/punctuation-safe) or its base stem
 * (first 5+ letter chars for inflections), masking any subsequent exact occurrences in `after`.
 */
export function buildClozePrompt(term: string, exampleSentence: string | null): ClozePrompt {
  const cleanTerm = (term || "").trim();
  const sentence = (exampleSentence || "").trim();
  if (!sentence || !cleanTerm) {
    return { before: "", answer: cleanTerm, after: "", foundInSentence: false };
  }

  const exactRe = new RegExp(
    `${UNICODE_BOUNDARY_BEFORE}(${escapeRegExp(cleanTerm)})${UNICODE_BOUNDARY_AFTER}`,
    "iu",
  );
  const exactMatch = exactRe.exec(sentence);
  if (exactMatch && exactMatch.index != null) {
    const rawAfter = sentence.slice(exactMatch.index + exactMatch[1].length);
    return {
      before: sentence.slice(0, exactMatch.index),
      answer: exactMatch[1],
      after: maskSubsequentOccurrences(rawAfter, cleanTerm, exactMatch[1]),
      foundInSentence: true,
    };
  }

  // Fallback for single-word inflections (e.g., "mitigate" matching "mitigated"/"mitigating")
  if (!cleanTerm.includes(" ") && cleanTerm.length >= 5 && /^[\p{L}]+$/u.test(cleanTerm)) {
    const stem = cleanTerm.slice(0, Math.max(4, cleanTerm.length - 2));
    const stemRe = new RegExp(
      `${UNICODE_BOUNDARY_BEFORE}(${escapeRegExp(stem)}\\p{L}*)${UNICODE_BOUNDARY_AFTER}`,
      "iu",
    );
    const stemMatch = stemRe.exec(sentence);
    if (stemMatch && stemMatch.index != null) {
      const rawAfter = sentence.slice(stemMatch.index + stemMatch[1].length);
      return {
        before: sentence.slice(0, stemMatch.index),
        answer: stemMatch[1],
        after: maskSubsequentOccurrences(rawAfter, cleanTerm, stemMatch[1]),
        foundInSentence: true,
      };
    }
  }

  return { before: "", answer: cleanTerm, after: "", foundInSentence: false };
}

export interface ClozePrompt {
  before: string;
  answer: string;
  after: string;
  foundInSentence: boolean;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Generates a fill-in-the-blank prompt from a card's example sentence.
 * Matches the full term (case-insensitive) or its base stem (first 5+ chars for inflections).
 */
export function buildClozePrompt(term: string, exampleSentence: string | null): ClozePrompt {
  const cleanTerm = (term || "").trim();
  const sentence = (exampleSentence || "").trim();
  if (!sentence || !cleanTerm) {
    return { before: "", answer: cleanTerm, after: "", foundInSentence: false };
  }

  const exactRe = new RegExp(`\\b(${escapeRegExp(cleanTerm)})\\b`, "i");
  const exactMatch = exactRe.exec(sentence);
  if (exactMatch && exactMatch.index != null) {
    return {
      before: sentence.slice(0, exactMatch.index),
      answer: exactMatch[1],
      after: sentence.slice(exactMatch.index + exactMatch[1].length),
      foundInSentence: true,
    };
  }

  // Fallback for single-word inflections (e.g., "mitigate" matching "mitigated"/"mitigating")
  if (!cleanTerm.includes(" ") && cleanTerm.length >= 5) {
    const stem = cleanTerm.slice(0, Math.max(4, cleanTerm.length - 2));
    const stemRe = new RegExp(`\\b(${escapeRegExp(stem)}[a-z]*)\\b`, "i");
    const stemMatch = stemRe.exec(sentence);
    if (stemMatch && stemMatch.index != null) {
      return {
        before: sentence.slice(0, stemMatch.index),
        answer: stemMatch[1],
        after: sentence.slice(stemMatch.index + stemMatch[1].length),
        foundInSentence: true,
      };
    }
  }

  return { before: "", answer: cleanTerm, after: "", foundInSentence: false };
}

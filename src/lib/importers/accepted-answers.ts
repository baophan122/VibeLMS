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

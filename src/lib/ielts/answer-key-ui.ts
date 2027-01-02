export function normalizeTfYnKey(
  type: "TRUE_FALSE_NOT_GIVEN" | "YES_NO_NOT_GIVEN",
  raw: string,
): string {
  const firstToken = raw
    .split("|")
    .map((part) => part.trim())
    .find(Boolean);
  if (!firstToken) return "";

  const normalized = firstToken.toUpperCase().replace(/\s+/g, " ");
  if (type === "TRUE_FALSE_NOT_GIVEN") {
    if (normalized === "T" || normalized === "TRUE") return "TRUE";
    if (normalized === "F" || normalized === "FALSE") return "FALSE";
    if (
      normalized === "NG" ||
      normalized === "N/G" ||
      normalized === "NOT GIVEN" ||
      normalized === "NOT_GIVEN" ||
      normalized === "NOTGIVEN"
    ) {
      return "NOT GIVEN";
    }
    return "";
  }

  if (normalized === "Y" || normalized === "YES") return "YES";
  if (normalized === "N" || normalized === "NO") return "NO";
  if (
    normalized === "NG" ||
    normalized === "N/G" ||
    normalized === "NOT GIVEN" ||
    normalized === "NOT_GIVEN" ||
    normalized === "NOTGIVEN"
  ) {
    return "NOT GIVEN";
  }
  return "";
}

export function parseSelectedOptionKeys(
  rawText: string,
  options: Array<{ key: string }>,
): string[] {
  const optionKeyMap = new Map<string, string>();
  for (const opt of options) {
    const trimmed = opt.key.trim();
    if (!trimmed) continue;
    const upper = trimmed.toUpperCase();
    if (!optionKeyMap.has(upper)) {
      optionKeyMap.set(upper, trimmed);
    }
  }

  const tokens = rawText
    .split(/[|,;]/)
    .map((part) => part.trim())
    .filter(Boolean);

  const seenUpper = new Set<string>();
  const result: string[] = [];
  for (const tok of tokens) {
    const upper = tok.toUpperCase();
    if (seenUpper.has(upper)) continue;
    seenUpper.add(upper);
    result.push(optionKeyMap.get(upper) ?? upper);
  }
  return result;
}

export function toggleMultiChoiceKey(
  rawText: string,
  optionKey: string,
  options: Array<{ key: string }>,
): string {
  const targetTrimmed = optionKey.trim();
  if (!targetTrimmed) return rawText;
  const targetUpper = targetTrimmed.toUpperCase();

  const selectedUpper = new Set(
    parseSelectedOptionKeys(rawText, options).map((k) => k.trim().toUpperCase()),
  );

  if (selectedUpper.has(targetUpper)) {
    selectedUpper.delete(targetUpper);
  } else {
    selectedUpper.add(targetUpper);
  }

  const ordered: string[] = [];
  const emittedUpper = new Set<string>();
  for (const opt of options) {
    const trimmed = opt.key.trim();
    if (!trimmed) continue;
    const upper = trimmed.toUpperCase();
    if (selectedUpper.has(upper) && !emittedUpper.has(upper)) {
      emittedUpper.add(upper);
      ordered.push(trimmed);
    }
  }

  return ordered.join("|");
}

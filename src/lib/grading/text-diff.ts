export interface DiffToken {
  type: "equal" | "add" | "remove";
  text: string;
}

/**
 * Lightweight word-level diff using LCS for comparing a student's
 * previous draft against a resubmitted revision.
 */
export function diffWords(oldText: string, newText: string): DiffToken[] {
  const a = (oldText || "").split(/(\s+)/).filter(Boolean);
  const b = (newText || "").split(/(\s+)/).filter(Boolean);

  // Guard against extreme essay lengths causing O(N*M) memory spikes
  if (a.length * b.length > 400_000) {
    const out: DiffToken[] = [];
    if (oldText) out.push({ type: "remove", text: oldText });
    if (newText) out.push({ type: "add", text: newText });
    return out;
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const tokens: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      tokens.push({ type: "equal", text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ type: "remove", text: a[i] });
      i++;
    } else {
      tokens.push({ type: "add", text: b[j] });
      j++;
    }
  }
  while (i < m) {
    tokens.push({ type: "remove", text: a[i++] });
  }
  while (j < n) {
    tokens.push({ type: "add", text: b[j++] });
  }

  // Merge adjacent tokens of the same type for clean rendering
  const merged: DiffToken[] = [];
  for (const tok of tokens) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === tok.type) {
      prev.text += tok.text;
    } else {
      merged.push({ ...tok });
    }
  }
  return merged;
}

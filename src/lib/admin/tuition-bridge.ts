const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidTuitionDateKey(key: unknown): key is string {
  return typeof key === "string" && DATE_KEY_RE.test(key);
}

export function escapeInlineScriptJson(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

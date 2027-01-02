/**
 * Escapes a single CSV cell value and guards against spreadsheet formula injection
 * (leading `=`, `+`, `-`, `@`, tab, or carriage return after optional whitespace).
 */
export function escapeCsvCell(val: string | number | null | undefined): string {
  const raw = val == null ? "" : String(val).replace(/\r?\n/g, " ");
  const s = /^\s*[=+\-@\t\r]/.test(raw) && typeof val !== "number" ? `'${raw}` : raw;
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

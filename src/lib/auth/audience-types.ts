export const UNIFIED_AUDIENCE_SCOPES = [
  "ALL",
  "CLASSROOM",
  "GENERAL_STUDENTS",
  "DIRECT_STUDENT",
  "PRIVATE",
] as const;

export type AudienceScope = (typeof UNIFIED_AUDIENCE_SCOPES)[number];

export function normalizeAudienceScope(raw: string | null | undefined): AudienceScope {
  const upper = String(raw ?? "ALL").toUpperCase();
  if ((UNIFIED_AUDIENCE_SCOPES as readonly string[]).includes(upper)) {
    return upper as AudienceScope;
  }
  return "ALL";
}

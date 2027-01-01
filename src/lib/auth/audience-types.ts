export const ASSIGNMENT_AUDIENCE_SCOPES = [
  "CLASSROOM",
  "DIRECT_STUDENT",
  "ALL",
  "IELTS_STUDENTS",
  "COMMUNICATION_STUDENTS",
] as const;

export type AssignmentAudienceScope = (typeof ASSIGNMENT_AUDIENCE_SCOPES)[number];

export const UNIFIED_AUDIENCE_SCOPES = [
  ...ASSIGNMENT_AUDIENCE_SCOPES,
  "PRIVATE",
] as const;

export type AudienceScope = (typeof UNIFIED_AUDIENCE_SCOPES)[number];

export function normalizeAudienceScope(raw: string | null | undefined): AudienceScope {
  const upper = String(raw ?? "ALL").toUpperCase();
  if (upper === "GENERAL_STUDENTS") {
    return "COMMUNICATION_STUDENTS";
  }
  if (upper === "PUBLIC_TEMPLATE") {
    return "ALL";
  }
  if ((UNIFIED_AUDIENCE_SCOPES as readonly string[]).includes(upper)) {
    return upper as AudienceScope;
  }
  return "ALL";
}

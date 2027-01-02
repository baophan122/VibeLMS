import type { Locale, Messages } from "@/lib/i18n/messages";

/**
 * Localizes an exercise or IELTS skill code into the active UI language.
 */
export function localizeExerciseSkill(skill: string, t: Messages): string {
  switch (skill) {
    case "LISTENING":
      return t.ielts.skillListening;
    case "READING":
      return t.ielts.skillReading;
    case "WRITING":
      return t.ielts.skillWriting;
    case "SPEAKING":
      return t.ielts.skillSpeaking;
    case "GRAMMAR":
      return t.exercises.skillGrammar;
    case "VOCABULARY":
      return t.exercises.skillVocabulary;
    case "MIXED":
      return t.exercises.skillMixed;
    default:
      return skill.replace(/_/g, " ");
  }
}

/**
 * Localizes a GradeRevision action enum string into a human-friendly label.
 */
export function revisionActionLabel(action: string, t: Messages, locale?: Locale): string {
  switch (action) {
    case "DRAFT_SAVED":
      return t.grading.revisionActionDraft;
    case "PUBLISHED":
      return t.grading.revisionActionPublished;
    case "REVISION_REQUESTED":
      return t.grading.revisionActionRevision;
    case "REGRADED":
      return locale === "vi" ? "Đã chấm lại" : "Regraded";
    default:
      return action.replace(/_/g, " ");
  }
}

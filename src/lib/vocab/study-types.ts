export interface StudyCard {
  id: string;
  deckId?: string;
  term: string;
  partOfSpeech: string | null;
  ipa: string | null;
  ipaUs: string | null;
  definition: string;
  exampleSentence: string | null;
  exampleTranslation: string | null;
  collocations: string[];
  synonyms: string[];
  isDue: boolean;
  stability: number;
  difficulty: number;
  reps: number;
  previews: Record<string, string>;
}

export type StudyMode =
  | "flashcards"
  | "learn"
  | "match"
  | "dictation"
  | "cloze"
  | "shadowing"
  | "audio";

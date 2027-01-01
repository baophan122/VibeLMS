export type ListeningAudioMode = "SINGLE" | "PER_SECTION";
export type IeltsSkillKey = "LISTENING" | "READING" | "WRITING" | "SPEAKING";
export type IeltsModuleKey = "ACADEMIC" | "GENERAL_TRAINING";

export interface IeltsBuilderQuestion {
  id?: string;
  questionNumber: number;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  acceptedAnswersText: string;
  maxWords: string;
  points: string;
  explanation: string;
}

export interface IeltsBuilderGroup {
  id?: string;
  title: string;
  instructions: string;
  passageText: string;
  mediaFileId: string | null;
  mediaFileName: string | null;
  audioFileId?: string | null;
  audioFileName?: string | null;
  promptMeta: Record<string, unknown> | null;
  questions: IeltsBuilderQuestion[];
}

export interface IeltsBuilderSection {
  id?: string;
  skill: IeltsSkillKey;
  durationMin: number;
  audioMode?: ListeningAudioMode;
  audioFileId: string | null;
  audioName: string | null;
  instructions: string;
  transcript?: string;
  groups: IeltsBuilderGroup[];
}

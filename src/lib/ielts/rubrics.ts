export interface RubricCriterionMeta {
  key: string;
  label: string;
  shortLabel: string;
  description: string;
  bandHints: Record<number, string>;
}

export const WRITING_TASK_1_RUBRIC: readonly RubricCriterionMeta[] = [
  {
    key: "taskAchievement",
    label: "Task Achievement",
    shortLabel: "TA",
    description: "Clear overview, accurate data/key features, >= 150 words, appropriate tone.",
    bandHints: {
      9: "Fully satisfies all requirements; skillful, accurate, complete overview.",
      8: "Covers all requirements sufficiently; presents, highlights, and illustrates key features clearly.",
      7: "Presents a clear overview of main trends/stages; key features highlighted well.",
      6: "Addresses requirements; presents an overview with information appropriately selected.",
      5: "Generally addresses the task; format may be inappropriate in places, no clear overview.",
      4: "Attempts to address task but misses key features or misreports major data.",
      3: "Fails to address the task adequately; minimal relevant detail or unclear position.",
      2: "Content barely relates to the prompt; disconnected ideas.",
      1: "Completely unrelated to the prompt or only a few isolated words.",
      0: "Did not attempt or unassessable.",
    },
  },
  {
    key: "coherenceCohesion",
    label: "Coherence & Cohesion",
    shortLabel: "CC",
    description: "Logical organization, clear paragraphing, natural cohesive devices.",
    bandHints: {
      9: "Effortless cohesion that attracts no attention; skillful paragraphing.",
      8: "Sequences information and ideas logically; manages all aspects of cohesion well.",
      7: "Logically organizes information; clear progression throughout with appropriate devices.",
      6: "Coherent overall arrangement; cohesive devices used effectively but may feel mechanical.",
      5: "Some organization present but overall progression lacks clarity; over/under-use of linkers.",
      4: "Information not arranged coherently; basic linking words used inaccurately.",
      3: "Ideas not logically organized; very limited cohesive devices.",
      2: "Very little control of organizational features.",
      1: "Fails to communicate any message coherently.",
      0: "Did not attempt or unassessable.",
    },
  },
  {
    key: "lexicalResource",
    label: "Lexical Resource",
    shortLabel: "LR",
    description: "Range, precision, collocation, word formation, and spelling.",
    bandHints: {
      9: "Natural, sophisticated control of lexical features; rare minor slips.",
      8: "Wide vocabulary used fluently and flexibly; skillful use of uncommon items.",
      7: "Sufficient range for flexibility and precision; awareness of style and collocation.",
      6: "Adequate range; attempts less common vocabulary with some inaccuracy.",
      5: "Limited range but minimally adequate; noticeable spelling/word-formation errors.",
      4: "Basic vocabulary used repetitively; frequent errors distort meaning.",
      3: "Only basic words with very limited control of word formation and spelling.",
      2: "Extremely limited vocabulary; isolated memorized phrases.",
      1: "Can only use a few isolated words.",
      0: "Did not attempt or unassessable.",
    },
  },
  {
    key: "grammaticalRange",
    label: "Grammatical Range & Accuracy",
    shortLabel: "GRA",
    description: "Sentence variety, complex structures, punctuation, error-free clauses.",
    bandHints: {
      9: "Wide range of structures with full flexibility and accuracy.",
      8: "Wide range of structures; majority of sentences are error-free.",
      7: "Uses variety of complex structures; frequent error-free sentences.",
      6: "Mix of simple and complex sentence forms; errors rarely reduce communication.",
      5: "Limited range; complex sentences attempted with frequent grammar errors.",
      4: "Very limited range; rare subordinate clauses; errors predominate.",
      3: "Attempts sentence forms but grammar and punctuation errors distort meaning.",
      2: "Cannot use sentence forms except memorized phrases.",
      1: "No control of sentence structure.",
      0: "Did not attempt or unassessable.",
    },
  },
];

export const WRITING_TASK_2_RUBRIC: readonly RubricCriterionMeta[] = [
  {
    ...WRITING_TASK_1_RUBRIC[0],
    label: "Task Response",
    shortLabel: "TR",
    description: "Clear position throughout, well-developed arguments & examples, >= 250 words.",
    bandHints: {
      9: "Fully addresses all parts with a fully developed, nuanced, well-supported position.",
      8: "Sufficiently addresses all parts; well-developed, relevant, extended ideas.",
      7: "Addresses all parts; clear position throughout; main ideas extended and supported.",
      6: "Addresses all parts though some more fully than others; relevant position.",
      5: "Addresses task only partially; position not always clear; limited development.",
      4: "Responds minimally or tangentially; unclear position and underdeveloped ideas.",
      3: "Does not adequately address any part of the prompt.",
      2: "Barely responds to the prompt with no clear position.",
      1: "Completely unrelated to the prompt.",
      0: "Did not attempt or unassessable.",
    },
  },
  WRITING_TASK_1_RUBRIC[1],
  WRITING_TASK_1_RUBRIC[2],
  WRITING_TASK_1_RUBRIC[3],
];

export const SPEAKING_RUBRIC: readonly RubricCriterionMeta[] = [
  {
    key: "fluencyCoherence",
    label: "Fluency & Coherence",
    shortLabel: "FC",
    description: "Flow of speech, minimal hesitation, logical topic development, discourse markers.",
    bandHints: {
      9: "Speaks fluently with only rare repetition or self-correction; fully coherent.",
      8: "Speaks fluently with occasional repetition; develops topics coherently and appropriately.",
      7: "Speaks at length without noticeable effort; flexible use of connectives.",
      6: "Willing to speak at length though may lose coherence occasionally.",
      5: "Usually maintains flow but uses repetition/slow speech to keep going.",
      4: "Cannot respond without noticeable pauses; speaks slowly with frequent repetition.",
      3: "Speaks with long pauses; limited ability to link simple sentences.",
      2: "Pauses lengthily before most words; little communication possible.",
      1: "No communication possible.",
      0: "Did not attempt.",
    },
  },
  {
    key: "lexicalResource",
    label: "Lexical Resource",
    shortLabel: "LR",
    description: "Idiomaticity, paraphrasing, precision, collocation range.",
    bandHints: {
      9: "Full flexibility and precision in all topics; natural idiomatic language.",
      8: "Wide vocabulary resource readily and flexibly used; skillful paraphrasing.",
      7: "Flexible discussion of variety of topics; some idiomatic vocabulary.",
      6: "Wide enough vocabulary to discuss topics at length; generally paraphrases well.",
      5: "Manages familiar/unfamiliar topics with limited flexibility; mixed paraphrasing.",
      4: "Sufficient only for familiar topics; frequent word-choice errors.",
      3: "Simple vocabulary for personal topics only; insufficient elsewhere.",
      2: "Only isolated words or memorized utterances.",
      1: "No rateable language.",
      0: "Did not attempt.",
    },
  },
  {
    key: "grammaticalRange",
    label: "Grammatical Range & Accuracy",
    shortLabel: "GRA",
    description: "Natural variety of tenses, conditionals, clauses, and grammatical accuracy.",
    bandHints: {
      9: "Full range of structures naturally and appropriately; consistently accurate.",
      8: "Wide range flexibly used; majority of sentences error-free.",
      7: "Range of complex structures with flexibility; frequent error-free sentences.",
      6: "Mix of short and complex structures with limited flexibility; minor errors.",
      5: "Basic sentence forms fairly accurate; complex structures contain frequent errors.",
      4: "Basic forms with rare subordinate structures; frequent errors cause misunderstanding.",
      3: "Attempts basic sentence forms with numerous errors.",
      2: "Cannot produce basic sentence forms.",
      1: "No rateable language.",
      0: "Did not attempt.",
    },
  },
  {
    key: "pronunciation",
    label: "Pronunciation",
    shortLabel: "P",
    description: "Clarity, word/sentence stress, intonation, connected speech features.",
    bandHints: {
      9: "Full range of pronunciation features effortlessly; effortless to understand.",
      8: "Wide range of features with flexible control; L1 accent has minimal effect.",
      7: "Shows positive features of Band 6 and some of Band 8; easy to understand.",
      6: "Range of features with mixed control; generally easy to understand throughout.",
      5: "Shows some effective features but lapses cause occasional difficulty.",
      4: "Limited range of features; frequent mispronunciations hinder comprehension.",
      3: "Speech is frequently unintelligible.",
      2: "Mostly unintelligible.",
      1: "No rateable speech.",
      0: "Did not attempt.",
    },
  },
];

export const ANNOTATION_CATEGORIES = [
  { key: "GRAMMAR", label: "Grammar", color: "#DC2626", bg: "rgba(220,38,38,0.14)" },
  { key: "LEXICAL", label: "Lexical / Vocab", color: "#7C3AED", bg: "rgba(124,58,237,0.14)" },
  { key: "COHERENCE", label: "Coherence", color: "#2563EB", bg: "rgba(37,99,235,0.14)" },
  { key: "TASK_ACHIEVEMENT", label: "Task Response", color: "#D97706", bg: "rgba(217,119,6,0.16)" },
  { key: "SPELLING", label: "Spelling", color: "#EA580C", bg: "rgba(234,88,12,0.15)" },
  { key: "PRONUNCIATION", label: "Pronunciation", color: "#059669", bg: "rgba(5,150,105,0.15)" },
  { key: "PRAISE", label: "Strength / Praise", color: "#16A34A", bg: "rgba(22,163,74,0.15)" },
] as const;

export type AnnotationCategory = (typeof ANNOTATION_CATEGORIES)[number]["key"];

export function getAnnotationCategoryMeta(category: string) {
  return ANNOTATION_CATEGORIES.find((c) => c.key === category) ?? ANNOTATION_CATEGORIES[0];
}

export const QUICK_FEEDBACK_TEMPLATES: Record<string, readonly string[]> = {
  GRAMMAR: [
    "Check subject–verb agreement here.",
    "Maintain consistent past/present tense across this clause.",
    "Missing or incorrect article (a / an / the).",
    "Combine these short sentences using a relative clause for higher GRA.",
  ],
  LEXICAL: [
    "Replace informal phrasing with a precise academic collocation.",
    "Avoid repeating this word; paraphrase with a synonym.",
    "Check word form (noun / verb / adjective / adverb).",
  ],
  COHERENCE: [
    "Start this paragraph with a clearer topic sentence.",
    "Vary cohesive devices instead of relying on mechanical linkers.",
    "Make the pronoun reference unambiguous.",
  ],
  TASK_ACHIEVEMENT: [
    "Add a clear overview summarizing the main trend before citing numbers.",
    "Extend this idea with a concrete example or explanation.",
    "Re-state your position clearly to stay focused on the prompt.",
  ],
  SPELLING: [
    "Double-check spelling of this academic term.",
    "Watch UK/US spelling consistency within the same essay.",
  ],
  PRONUNCIATION: [
    "Watch final consonant endings (/s/, /t/, /d/).",
    "Place stronger stress on the key content word here.",
    "Use smoother linking/chunking to sound more natural.",
  ],
  PRAISE: [
    "Crisp, natural academic phrasing!",
    "Well-developed supporting argument.",
    "Strong overview accurately synthesizing the key features.",
  ],
};

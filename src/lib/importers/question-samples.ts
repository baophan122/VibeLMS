export const SAMPLE_IMPORT_JSON = JSON.stringify(
  {
    questions: [
      {
        groupTitle: "Reading Comprehension Drill",
        type: "TRUE_FALSE_NOT_GIVEN",
        prompt: "Urban gardens reduce summer street temperatures in all European capitals.",
        options: [
          { key: "TRUE", label: "TRUE" },
          { key: "FALSE", label: "FALSE" },
          { key: "NOT GIVEN", label: "NOT GIVEN" },
        ],
        acceptedAnswers: ["NOT GIVEN"],
        points: 1,
        explanation: "The passage mentions selected cities, not all European capitals.",
      },
      {
        groupTitle: "Reading Comprehension Drill",
        type: "FILL_BLANK",
        prompt: "Write NO MORE THAN TWO WORDS: Cities capture rainwater using permeable ____.",
        acceptedAnswers: ["pavements", "pavement"],
        maxWords: 2,
        points: 1,
      },
    ],
  },
  null,
  2,
);

export const SAMPLE_IMPORT_CSV = `groupTitle,type,prompt,options,acceptedAnswers,maxWords,points,explanation
Grammar Collocations,SINGLE_CHOICE,"Choose the best verb: Scientists ___ out a three-year study.",A:made|B:carried|C:took|D:did,B,,1,"'Carry out a study' is the standard academic collocation."
Vocabulary Completion,FILL_BLANK,"Complete with ONE word: The proposal met with fierce ____ from residents.",,opposition,1,1,`;

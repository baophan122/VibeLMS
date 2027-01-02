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
      {
        groupTitle: "Matching Opinions",
        type: "MATCHING_INFO",
        prompt: "The cycle helmet",
        options: [
          { key: "A", label: "Too expensive for most students" },
          { key: "B", label: "Could be made lighter" },
          { key: "C", label: "Hard to repair after damage" },
          { key: "D", label: "Uses recycled materials" },
        ],
        acceptedAnswers: ["B"],
        points: 1,
      },
      {
        groupTitle: "Matching Opinions",
        type: "MATCHING_INFO",
        prompt: "The folding lock",
        options: [
          { key: "A", label: "Too expensive for most students" },
          { key: "B", label: "Could be made lighter" },
          { key: "C", label: "Hard to repair after damage" },
          { key: "D", label: "Uses recycled materials" },
        ],
        acceptedAnswers: ["A"],
        points: 1,
      },
      {
        groupTitle: "Word-Bank Summary",
        type: "SUMMARY_COMPLETION",
        prompt: "Early desert buildings relied on shaded ____ to cool interior rooms.",
        options: [
          { key: "A", label: "courtyards" },
          { key: "B", label: "turbines" },
          { key: "C", label: "pipelines" },
        ],
        acceptedAnswers: ["A"],
        points: 1,
      },
    ],
  },
  null,
  2,
);

export const SAMPLE_IMPORT_CSV = `groupTitle,type,prompt,options,acceptedAnswers,maxWords,points,explanation
Grammar Collocations,SINGLE_CHOICE,"Choose the best verb: Scientists ___ out a three-year study.",A:made|B:carried|C:took|D:did,B,,1,"'Carry out a study' is the standard academic collocation."
Vocabulary Completion,FILL_BLANK,"Complete with ONE word: The proposal met with fierce ____ from residents.",,opposition,1,1,
Matching Comments,MATCHING_INFO,"The cycle helmet",A:Too expensive|B:Could be lighter|C:Hard to repair|D:Recycled materials,B,,1,
Matching Comments,MATCHING_INFO,"The folding lock",A:Too expensive|B:Could be lighter|C:Hard to repair|D:Recycled materials,A,,1,
Word-Bank Summary,SUMMARY_COMPLETION,"Early desert buildings relied on shaded ____ to cool rooms.",A:courtyards|B:turbines|C:pipelines,A,,1,`;

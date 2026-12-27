export interface SeedQuestionDef {
  questionNumber?: number;
  type: string;
  prompt: string;
  options?: Array<{ key: string; label: string }>;
  acceptedAnswers?: string[];
  maxWords?: number | null;
  points?: number;
  explanation?: string;
}

export interface SeedGroupDef {
  title: string;
  instructions: string;
  passageText?: string | null;
  promptMeta?: Record<string, unknown>;
  attachChart?: boolean;
  questions: SeedQuestionDef[];
}

const TFNG_OPTS = [
  { key: "TRUE", label: "TRUE" },
  { key: "FALSE", label: "FALSE" },
  { key: "NOT GIVEN", label: "NOT GIVEN" },
];

const YNNG_OPTS = [
  { key: "YES", label: "YES" },
  { key: "NO", label: "NO" },
  { key: "NOT GIVEN", label: "NOT GIVEN" },
];

export const LISTENING_GROUPS: SeedGroupDef[] = [
  {
    title: "Part 1 — Harbour Community Centre Membership",
    instructions: "Questions 1–10. Complete the form and answer the multiple-choice questions. Write NO MORE THAN TWO WORDS AND/OR A NUMBER.",
    passageText:
      "Transcript snippet (demo): Receptionist greets a new resident, Daniel Brooks, joining the Harbour Community Centre. Standard annual pass is £85, locker rental is on Level 2, evening swimming starts at 6:30 pm on Tuesdays and Thursdays, and the pottery studio holds 14 participants.",
    questions: [
      { questionNumber: 1, type: "FILL_BLANK", prompt: "Applicant surname: Daniel ____", acceptedAnswers: ["Brooks"], maxWords: 1 },
      { questionNumber: 2, type: "FILL_BLANK", prompt: "Preferred membership type: ____ pass", acceptedAnswers: ["annual", "standard annual"], maxWords: 2 },
      { questionNumber: 3, type: "FILL_BLANK", prompt: "Standard yearly fee (GBP): £____", acceptedAnswers: ["85", "85.00"], maxWords: 1 },
      { questionNumber: 4, type: "FILL_BLANK", prompt: "Locker room location: Level ____", acceptedAnswers: ["2", "two"], maxWords: 1 },
      { questionNumber: 5, type: "FILL_BLANK", prompt: "Evening swimming start time: ____ pm", acceptedAnswers: ["6:30", "6.30"], maxWords: 1 },
      { questionNumber: 6, type: "FILL_BLANK", prompt: "Evening swimming days: Tuesday and ____", acceptedAnswers: ["Thursday", "Thursdays"], maxWords: 1 },
      { questionNumber: 7, type: "FILL_BLANK", prompt: "Maximum capacity of the pottery studio: ____ participants", acceptedAnswers: ["14", "fourteen"], maxWords: 1 },
      {
        questionNumber: 8,
        type: "SINGLE_CHOICE",
        prompt: "Which document must Daniel bring on his first visit?",
        options: [
          { key: "A", label: "A passport photograph" },
          { key: "B", label: "Proof of local address" },
          { key: "C", label: "A doctor's certificate" },
          { key: "D", label: "An employer reference" },
        ],
        acceptedAnswers: ["B"],
      },
      {
        questionNumber: 9,
        type: "SINGLE_CHOICE",
        prompt: "Parking near the rear entrance is free after:",
        options: [
          { key: "A", label: "5:00 pm" },
          { key: "B", label: "6:00 pm" },
          { key: "C", label: "7:30 pm" },
          { key: "D", label: "8:00 pm" },
        ],
        acceptedAnswers: ["B"],
      },
      {
        questionNumber: 10,
        type: "SINGLE_CHOICE",
        prompt: "How does the centre announce schedule changes?",
        options: [
          { key: "A", label: "Printed newsletter" },
          { key: "B", label: "Phone call" },
          { key: "C", label: "Mobile app notification" },
          { key: "D", label: "Radio bulletin" },
        ],
        acceptedAnswers: ["C"],
      },
    ],
  },
  {
    title: "Part 2 — City Botanic Gardens Orientation",
    instructions: "Questions 11–20. Choose the correct letter A–D or complete the notes.",
    questions: [
      {
        questionNumber: 11,
        type: "SINGLE_CHOICE",
        prompt: "The glasshouse was originally restored in:",
        options: [
          { key: "A", label: "1984" },
          { key: "B", label: "1992" },
          { key: "C", label: "2001" },
          { key: "D", label: "2010" },
        ],
        acceptedAnswers: ["B"],
      },
      {
        questionNumber: 12,
        type: "SINGLE_CHOICE",
        prompt: "Which zone contains the rarest medicinal plants?",
        options: [
          { key: "A", label: "East Terrace" },
          { key: "B", label: "Alpine Courtyard" },
          { key: "C", label: "Rainforest Conservatory" },
          { key: "D", label: "River Meadow" },
        ],
        acceptedAnswers: ["C"],
      },
      {
        questionNumber: 13,
        type: "SINGLE_CHOICE",
        prompt: "Guided tours depart every hour from the:",
        options: [
          { key: "A", label: "South Gate" },
          { key: "B", label: "Herbarium Steps" },
          { key: "C", label: "Education Pavilion" },
          { key: "D", label: "Café Patio" },
        ],
        acceptedAnswers: ["C"],
      },
      {
        questionNumber: 14,
        type: "SINGLE_CHOICE",
        prompt: "Visitors are asked NOT to bring into the gardens:",
        options: [
          { key: "A", label: "Sketchbooks" },
          { key: "B", label: "Folding bicycles" },
          { key: "C", label: "Water bottles" },
          { key: "D", label: "Umbrellas" },
        ],
        acceptedAnswers: ["B"],
      },
      { questionNumber: 15, type: "DIAGRAM_LABEL", prompt: "Map label A (north of the duck pond): ____ Bridge", acceptedAnswers: ["Cedar"], maxWords: 1 },
      { questionNumber: 16, type: "DIAGRAM_LABEL", prompt: "Map label B (beside the rose garden): ____ Bench area", acceptedAnswers: ["Shaded", "Picnic"], maxWords: 1 },
      { questionNumber: 17, type: "DIAGRAM_LABEL", prompt: "Map label C (west wing building): Seed ____", acceptedAnswers: ["Library"], maxWords: 1 },
      { questionNumber: 18, type: "DIAGRAM_LABEL", prompt: "Map label D (south corner): ____ Café", acceptedAnswers: ["Orchard"], maxWords: 1 },
      { questionNumber: 19, type: "FILL_BLANK", prompt: "Children's weekend workshop costs £____ per child.", acceptedAnswers: ["6", "6.00", "six"], maxWords: 1 },
      { questionNumber: 20, type: "FILL_BLANK", prompt: "Volunteer applications close at the end of ____.", acceptedAnswers: ["April"], maxWords: 1 },
    ],
  },
  {
    title: "Part 3 — Seminar Discussion: Urban Acoustics",
    instructions: "Questions 21–30. Answer the multiple-choice and matching questions.",
    questions: [
      {
        questionNumber: 21,
        type: "SINGLE_CHOICE",
        prompt: "Why did Maya and Liam select urban acoustics for their research project?",
        options: [
          { key: "A", label: "Data was already available in the library" },
          { key: "B", label: "Their tutor recommended the topic" },
          { key: "C", label: "They noticed noise differences on their commute" },
          { key: "D", label: "It received extra funding" },
        ],
        acceptedAnswers: ["C"],
      },
      {
        questionNumber: 22,
        type: "SINGLE_CHOICE",
        prompt: "What limitation did they find in earlier municipal surveys?",
        options: [
          { key: "A", label: "Measurements occurred only at midday" },
          { key: "B", label: "Sensors ignored low-frequency traffic" },
          { key: "C", label: "Too few streets were sampled" },
          { key: "D", label: "Public parks were excluded" },
        ],
        acceptedAnswers: ["A"],
      },
      {
        questionNumber: 23,
        type: "SINGLE_CHOICE",
        prompt: "Which surface material reduced reflected sound the most?",
        options: [
          { key: "A", label: "Polished granite" },
          { key: "B", label: "Porous asphalt" },
          { key: "C", label: "Painted concrete" },
          { key: "D", label: "Cobblestone" },
        ],
        acceptedAnswers: ["B"],
      },
      {
        questionNumber: 24,
        type: "SINGLE_CHOICE",
        prompt: "Their supervisor advises presenting results first as a:",
        options: [
          { key: "A", label: "Poster" },
          { key: "B", label: "Heat map" },
          { key: "C", label: "Short film" },
          { key: "D", label: "Raw spreadsheet" },
        ],
        acceptedAnswers: ["B"],
      },
      {
        questionNumber: 25,
        type: "SINGLE_CHOICE",
        prompt: "What risk worries Liam most about street-level microphones?",
        options: [
          { key: "A", label: "Battery drain" },
          { key: "B", label: "Wind distortion" },
          { key: "C", label: "Software licensing" },
          { key: "D", label: "Calibration drift" },
        ],
        acceptedAnswers: ["B"],
      },
      { questionNumber: 26, type: "FILL_BLANK", prompt: "Total monitoring stations planned: ____", acceptedAnswers: ["12", "twelve"], maxWords: 1 },
      { questionNumber: 27, type: "FILL_BLANK", prompt: "Recommended interval between readings: ____ minutes", acceptedAnswers: ["15", "fifteen"], maxWords: 1 },
      { questionNumber: 28, type: "FILL_BLANK", prompt: "Primary daytime target threshold: ____ decibels", acceptedAnswers: ["55", "fifty-five"], maxWords: 1 },
      { questionNumber: 29, type: "FILL_BLANK", prompt: "Draft methodology chapter deadline: ____ May", acceptedAnswers: ["18", "18th"], maxWords: 1 },
      { questionNumber: 30, type: "FILL_BLANK", prompt: "Final presentation room: Building ____", acceptedAnswers: ["K", "K4"], maxWords: 1 },
    ],
  },
  {
    title: "Part 4 — Lecture: Tidal Energy Engineering",
    instructions: "Questions 31–40. Complete the lecture notes. Write NO MORE THAN TWO WORDS for each answer.",
    questions: [
      { questionNumber: 31, type: "TABLE_COMPLETION", prompt: "Unlike wind, tidal cycles are completely ____.", acceptedAnswers: ["predictable"], maxWords: 1 },
      { questionNumber: 32, type: "TABLE_COMPLETION", prompt: "Water is roughly 800 times ____ than air.", acceptedAnswers: ["denser"], maxWords: 1 },
      { questionNumber: 33, type: "TABLE_COMPLETION", prompt: "Early barrages disrupted local ____ migration.", acceptedAnswers: ["fish"], maxWords: 1 },
      { questionNumber: 34, type: "TABLE_COMPLETION", prompt: "Modern turbines sit directly on the ____.", acceptedAnswers: ["seabed", "sea bed"], maxWords: 2 },
      { questionNumber: 35, type: "TABLE_COMPLETION", prompt: "Subsea blades rotate slowly to protect ____ life.", acceptedAnswers: ["marine"], maxWords: 1 },
      { questionNumber: 36, type: "TABLE_COMPLETION", prompt: "Major maintenance challenge: saltwater ____.", acceptedAnswers: ["corrosion"], maxWords: 1 },
      { questionNumber: 37, type: "TABLE_COMPLETION", prompt: "Engineers apply special ____ coatings to reduce barnacles.", acceptedAnswers: ["non-toxic", "antifouling"], maxWords: 2 },
      { questionNumber: 38, type: "TABLE_COMPLETION", prompt: "Connecting distant bays requires high-voltage ____ cables.", acceptedAnswers: ["undersea", "submarine"], maxWords: 1 },
      { questionNumber: 39, type: "TABLE_COMPLETION", prompt: "Pilot arrays now supply power to remote ____ communities.", acceptedAnswers: ["island", "coastal"], maxWords: 1 },
      { questionNumber: 40, type: "TABLE_COMPLETION", prompt: "Grid operators pair tidal power with ____ storage.", acceptedAnswers: ["battery"], maxWords: 1 },
    ],
  },
];

export const READING_GROUPS: SeedGroupDef[] = [
  {
    title: "Passage 1 — The Return of Urban Forests",
    instructions: "Questions 1–13. Read the passage and answer the questions.",
    passageText: `A. For much of the twentieth century, urban planning prioritised the smooth movement of vehicles over ecological health. Broad asphalt boulevards replaced shaded lanes, and pocket parks were frequently paved over to create additional parking. Yet rising summer temperatures and intensifying stormwater events have forced municipal leaders to reconsider the value of urban canopies.

B. Recent satellite surveys across forty-two metropolitan areas show that districts with at least thirty per cent tree cover record daytime air temperatures up to 3.4 degrees Celsius lower than neighbouring concrete zones. This cooling effect arises from two complementary processes: direct shading of buildings and roads, and evapotranspiration, in which leaves release water vapour that absorbs surrounding heat. Lower street temperatures also trim peak electricity demand for air conditioning, reducing strain on power grids during heatwaves.

C. Beyond thermal relief, street trees act as living drainage infrastructure. During heavy downpours, a mature oak can intercept more than 1,500 litres of rainwater before it reaches pavement, easing pressure on ageing storm drains. Tree roots simultaneously loosen compacted soil, improving infiltration and filtering oil residues and heavy metals washed from roads.

D. Critics sometimes point to maintenance budgets—pruning, root barriers near underground cables, and leaf collection—as reasons to favour decorative shrubs instead. However, long-term economic audits tell a different story. In Melbourne and Rotterdam, every dollar invested in street trees returned roughly three dollars in avoided flood damage, energy savings, and improved public health outcomes over a fifteen-year horizon.

E. Crucially, sociologists emphasize equity in planting strategies. Historically, affluent neighbourhoods enjoyed denser canopies, while lower-income industrial districts endured hotter streets and higher rates of respiratory illness. Modern urban forestry programmes therefore pair climate data with census maps, ensuring that newly planted corridors first serve communities facing the sharpest heat exposure.

F. Selecting the right species matters just as much as finding planting space. Monocultures leave cities vulnerable to pests such as the emerald ash borer, which devastated millions of North American street trees in two decades. Today, arborists cultivate diverse palettes mixing native oaks, drought-tolerant elms, and flowering maples capable of adapting to warmer winters and unpredictable rainfall.`,
    questions: [
      { questionNumber: 1, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Urban planners in the twentieth century generally favoured ecological corridors over roads.", options: TFNG_OPTS, acceptedAnswers: ["FALSE"], explanation: "Paragraph A states planning prioritised vehicle movement over ecological health." },
      { questionNumber: 2, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Satellite studies covered forty-two metropolitan areas.", options: TFNG_OPTS, acceptedAnswers: ["TRUE"], explanation: "Paragraph B cites surveys across forty-two metropolitan areas." },
      { questionNumber: 3, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Evapotranspiration raises peak electricity demand in summer.", options: TFNG_OPTS, acceptedAnswers: ["FALSE"], explanation: "It lowers temperatures and trims peak electricity demand." },
      { questionNumber: 4, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Every European city has mandated thirty per cent canopy coverage by 2030.", options: TFNG_OPTS, acceptedAnswers: ["NOT GIVEN"], explanation: "No Europe-wide mandate or 2030 deadline is mentioned." },
      { questionNumber: 5, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Tree roots help filter pollutants from road runoff.", options: TFNG_OPTS, acceptedAnswers: ["TRUE"], explanation: "Paragraph C notes roots filter oil residues and heavy metals." },
      { questionNumber: 6, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Rotterdam's street trees returned roughly three dollars per dollar invested.", options: TFNG_OPTS, acceptedAnswers: ["TRUE"], explanation: "Explicitly stated in Paragraph D." },
      { questionNumber: 7, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Affluent districts historically suffered worse heat exposure than industrial ones.", options: TFNG_OPTS, acceptedAnswers: ["FALSE"], explanation: "Paragraph E reports the reverse." },
      { questionNumber: 8, type: "FILL_BLANK", prompt: "Complete using ONE word: Lower street temperatures come from direct shading and ____.", acceptedAnswers: ["evapotranspiration"], maxWords: 1 },
      { questionNumber: 9, type: "FILL_BLANK", prompt: "A mature oak can intercept over ____ litres of rainwater during heavy storms.", acceptedAnswers: ["1,500", "1500"], maxWords: 1 },
      { questionNumber: 10, type: "FILL_BLANK", prompt: "Economic audits examined benefits over a ____-year horizon.", acceptedAnswers: ["fifteen", "15"], maxWords: 1 },
      { questionNumber: 11, type: "FILL_BLANK", prompt: "Forestry teams combine climate data with ____ maps to promote fairness.", acceptedAnswers: ["census"], maxWords: 1 },
      { questionNumber: 12, type: "FILL_BLANK", prompt: "Single-species plantings are called ____, leaving streets vulnerable to pests.", acceptedAnswers: ["monocultures"], maxWords: 1 },
      { questionNumber: 13, type: "FILL_BLANK", prompt: "The pest mentioned for devastating ash trees is the emerald ____ borer.", acceptedAnswers: ["ash"], maxWords: 1 },
    ],
  },
  {
    title: "Passage 2 — Reading in the Age of Short Video",
    instructions: "Questions 14–26. Match headings and answer the comprehension questions.",
    passageText: `A. Cognitive neuroscientists have long noted that deep reading—the slow, inferential engagement with extended prose—does not emerge automatically like spoken language. Instead, the brain repurposes visual and linguistic circuits originally evolved for tracking objects and interpreting speech, building new pathways over years of sustained practice.

B. Recent university surveys reveal a subtle shift in how undergraduates approach long texts. Many students report still reading as many words per day as previous cohorts, yet those words arrive in fragmented bursts: headlines, chat messages, slide bullets, and captions. When confronted with a forty-page monograph, skimming accelerates while patience for complex argumentation declines.

C. Crucially, researchers caution against simplistic nostalgia. Digital reading offers genuine advantages: instant cross-referencing, adjustable typography for dyslexic learners, and global access to scientific literature once locked inside elite libraries. The pedagogical challenge is not banning screens but cultivating deliberate switching between rapid scanning and reflective reading.

D. Several secondary schools have experimented with structured "analog seminars." For thirty minutes, students annotate printed essays with pencils before opening laptops for debate and fact-checking. Preliminary assessments indicate stronger recall of causal links and greater willingness to revise initial opinions when ideas are encountered slowly.

E. Publishers, too, are adapting. Long-form audio editions and interactive marginalia apps now invite readers to pause at pivotal paragraphs, answer self-check prompts, and compare interpretations with peers—turning solitary endurance into collaborative inquiry.`,
    questions: [
      {
        questionNumber: 14,
        type: "MATCHING_HEADINGS",
        prompt: "Choose the best heading for Paragraph A.",
        options: [
          { key: "i", label: "How the brain constructs deep reading" },
          { key: "ii", label: "Banning smartphones in libraries" },
          { key: "iii", label: "Collaborative tools for modern readers" },
          { key: "iv", label: "The decline of public bookshops" },
          { key: "v", label: "Benefits of accessible digital texts" },
        ],
        acceptedAnswers: ["i"],
      },
      {
        questionNumber: 15,
        type: "MATCHING_HEADINGS",
        prompt: "Choose the best heading for Paragraph C.",
        options: [
          { key: "i", label: "How the brain constructs deep reading" },
          { key: "ii", label: "Banning smartphones in libraries" },
          { key: "iii", label: "Collaborative tools for modern readers" },
          { key: "iv", label: "The decline of public bookshops" },
          { key: "v", label: "Benefits of accessible digital texts" },
        ],
        acceptedAnswers: ["v"],
      },
      {
        questionNumber: 16,
        type: "MATCHING_HEADINGS",
        prompt: "Choose the best heading for Paragraph E.",
        options: [
          { key: "i", label: "How the brain constructs deep reading" },
          { key: "ii", label: "Banning smartphones in libraries" },
          { key: "iii", label: "Collaborative tools for modern readers" },
          { key: "iv", label: "The decline of public bookshops" },
          { key: "v", label: "Benefits of accessible digital texts" },
        ],
        acceptedAnswers: ["iii"],
      },
      { questionNumber: 17, type: "YES_NO_NOT_GIVEN", prompt: "Deep reading develops automatically in the same way as spoken language.", options: YNNG_OPTS, acceptedAnswers: ["NO"] },
      { questionNumber: 18, type: "YES_NO_NOT_GIVEN", prompt: "Today's undergraduates consume fewer total words daily than earlier cohorts.", options: YNNG_OPTS, acceptedAnswers: ["NO"] },
      { questionNumber: 19, type: "YES_NO_NOT_GIVEN", prompt: "Adjustable typography can assist learners with dyslexia.", options: YNNG_OPTS, acceptedAnswers: ["YES"] },
      { questionNumber: 20, type: "YES_NO_NOT_GIVEN", prompt: "Analog seminars completely prohibit laptop use throughout the school day.", options: YNNG_OPTS, acceptedAnswers: ["NO"] },
      { questionNumber: 21, type: "YES_NO_NOT_GIVEN", prompt: "Printed essays are cheaper to produce than interactive e-books.", options: YNNG_OPTS, acceptedAnswers: ["NOT GIVEN"] },
      { questionNumber: 22, type: "SENTENCE_COMPLETION", prompt: "Reading a long book requires deliberate switching between scanning and ____ reading.", acceptedAnswers: ["reflective"], maxWords: 1 },
      { questionNumber: 23, type: "SENTENCE_COMPLETION", prompt: "Students annotate printed essays with ____ before class debate.", acceptedAnswers: ["pencils", "pencil"], maxWords: 1 },
      { questionNumber: 24, type: "SENTENCE_COMPLETION", prompt: "Analog seminars improved students' recall of ____ links.", acceptedAnswers: ["causal"], maxWords: 1 },
      {
        questionNumber: 25,
        type: "SINGLE_CHOICE",
        prompt: "What is the author's overall stance on screens in education?",
        options: [
          { key: "A", label: "Screens should be banned entirely" },
          { key: "B", label: "Readers should learn when to scan and when to read deeply" },
          { key: "C", label: "Printed books are obsolete" },
          { key: "D", label: "Audio editions eliminate reading comprehension" },
        ],
        acceptedAnswers: ["B"],
      },
      {
        questionNumber: 26,
        type: "SINGLE_CHOICE",
        prompt: "Interactive marginalia apps encourage readers to:",
        options: [
          { key: "A", label: "Read chapters as rapidly as possible" },
          { key: "B", label: "Skip supporting arguments" },
          { key: "C", label: "Pause, self-check, and compare interpretations" },
          { key: "D", label: "Avoid peer discussion" },
        ],
        acceptedAnswers: ["C"],
      },
    ],
  },
  {
    title: "Passage 3 — Ancient Maritime Navigation in the Pacific",
    instructions: "Questions 27–40. Complete the summary and answer the questions.",
    passageText: `Centuries before European ships carried magnetic compasses across open oceans, Polynesian wayfinders crossed thousands of kilometres of the Pacific without metal instruments or paper charts. Their success rested on an integrated knowledge system passed down orally through generations of master navigators.

First, wayfinders relied on a mental star compass dividing the horizon into thirty-two named houses. By memorising where major constellations rose and set across the seasons, crews could hold a remarkably steady heading even as wind patterns shifted. When clouds obscured the night sky, navigators turned to the sea itself. Ocean swells travelling from distant storms maintain consistent directions over vast distances, subtly altering the pitch and roll of a wooden double-hulled canoe. Experienced navigators claimed to distinguish intersecting swell patterns through the soles of their feet while seated on deck.

Daytime navigation added biological cues. Seabirds such as noddies and white terns fly out to feed at dawn and return directly to island roosts at dusk, pointing sailors toward land hidden far beyond the horizon. Driftwood, floating coconuts, and faint turquoise reflections beneath low clouds—caused by sunlight bouncing off shallow lagoons—provided further confirmation of approaching atolls.

Modern experimental voyages, notably those led by the Polynesian Voyaging Society's vessel Hōkūleʻa, demonstrated the enduring precision of these techniques. In 1976, navigator Mau Piailug guided the canoe over 4,000 kilometres from Hawaii to Tahiti using only traditional cues, reshaping scholarly understanding of human migration across the planet's largest ocean.`,
    questions: [
      { questionNumber: 27, type: "SUMMARY_COMPLETION", prompt: "Wayfinders crossed the Pacific without metal instruments or paper ____.", acceptedAnswers: ["charts"], maxWords: 1 },
      { questionNumber: 28, type: "SUMMARY_COMPLETION", prompt: "Their horizon star compass contained ____ named houses.", acceptedAnswers: ["thirty-two", "32"], maxWords: 1 },
      { questionNumber: 29, type: "SUMMARY_COMPLETION", prompt: "When clouds hid stars, crews sensed ocean ____ moving across the sea.", acceptedAnswers: ["swells", "swell"], maxWords: 1 },
      { questionNumber: 30, type: "SUMMARY_COMPLETION", prompt: "Navigators used the ____ of their feet to detect canoe tilt.", acceptedAnswers: ["soles"], maxWords: 1 },
      { questionNumber: 31, type: "SUMMARY_COMPLETION", prompt: "Seabirds fly toward land roosts at ____.", acceptedAnswers: ["dusk"], maxWords: 1 },
      { questionNumber: 32, type: "SUMMARY_COMPLETION", prompt: "Turquoise reflections under clouds signal shallow ____ below.", acceptedAnswers: ["lagoons", "lagoon"], maxWords: 1 },
      { questionNumber: 33, type: "SUMMARY_COMPLETION", prompt: "The experimental voyage of 1976 sailed from Hawaii to ____.", acceptedAnswers: ["Tahiti"], maxWords: 1 },
      { questionNumber: 34, type: "SHORT_ANSWER", prompt: "How far (in kilometres) did Hōkūleʻa sail in 1976?", acceptedAnswers: ["4,000", "4000", "over 4,000", "over 4000"], maxWords: 2 },
      { questionNumber: 35, type: "SHORT_ANSWER", prompt: "Who navigated Hōkūleʻa during the 1976 journey?", acceptedAnswers: ["Mau Piailug"], maxWords: 2 },
      { questionNumber: 36, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Polynesian navigators relied primarily on magnetic compasses.", options: TFNG_OPTS, acceptedAnswers: ["FALSE"] },
      { questionNumber: 37, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Wayfinding knowledge was preserved through oral tradition.", options: TFNG_OPTS, acceptedAnswers: ["TRUE"] },
      { questionNumber: 38, type: "TRUE_FALSE_NOT_GIVEN", prompt: "White terns stay exclusively on land throughout the day.", options: TFNG_OPTS, acceptedAnswers: ["FALSE"] },
      { questionNumber: 39, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Driftwood was used alongside cloud colour to identify land.", options: TFNG_OPTS, acceptedAnswers: ["TRUE"] },
      { questionNumber: 40, type: "TRUE_FALSE_NOT_GIVEN", prompt: "Every modern Pacific ferry still employs star-compass training.", options: TFNG_OPTS, acceptedAnswers: ["NOT GIVEN"] },
    ],
  },
];

export const WRITING_GROUPS: SeedGroupDef[] = [
  {
    title: "Writing Task 1 — Academic Line Chart (Minimum 150 words)",
    instructions: "You should spend about 20 minutes on this task. Write at least 150 words.",
    attachChart: true,
    passageText:
      "The chart shows the percentage of electricity generated from three renewable sources (Solar, Wind, and Hydro) in a European region between 2010 and 2024.\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant.",
    promptMeta: { minWords: 150, recommendedMinutes: 20, task: "task1" },
    questions: [
      {
        questionNumber: 1,
        type: "FREE_WRITING",
        prompt: "Write your Task 1 report (at least 150 words).",
        points: 9,
      },
    ],
  },
  {
    title: "Writing Task 2 — Opinion Essay (Minimum 250 words)",
    instructions: "You should spend about 40 minutes on this task. Write at least 250 words.",
    passageText:
      "Some people believe that universities should focus strictly on preparing students for specific careers, while others argue that higher education should prioritize broad critical thinking and cultural knowledge.\n\nDiscuss both views and give your own opinion.",
    promptMeta: { minWords: 250, recommendedMinutes: 40, task: "task2" },
    questions: [
      {
        questionNumber: 2,
        type: "FREE_WRITING",
        prompt: "Write your Task 2 essay (at least 250 words).",
        points: 9,
      },
    ],
  },
];

export const SPEAKING_GROUPS: SeedGroupDef[] = [
  {
    title: "Speaking Part 1 — Introduction & Everyday Topics",
    instructions: "Answer each question naturally in 20–30 seconds.",
    promptMeta: { part: 1, prepSec: 0, talkSec: 45 },
    questions: [
      { questionNumber: 1, type: "SPEAKING_AUDIO", prompt: "Do you work or study at the moment, and what do you enjoy most about it?", points: 9 },
      { questionNumber: 2, type: "SPEAKING_AUDIO", prompt: "How do you usually spend a quiet weekend morning?", points: 9 },
      { questionNumber: 3, type: "SPEAKING_AUDIO", prompt: "Have your reading habits changed since you started using a smartphone?", points: 9 },
    ],
  },
  {
    title: "Speaking Part 2 — Individual Long Turn (Cue Card)",
    instructions: "You have 1 minute to prepare and up to 2 minutes to speak.",
    passageText:
      "Describe a skill you learned outside of school that has been useful in your life.\n\nYou should say:\n• what the skill is\n• how and where you learned it\n• what challenges you faced while learning it\n• and explain why this skill continues to help you today.",
    promptMeta: { part: 2, prepSec: 60, talkSec: 120 },
    questions: [
      { questionNumber: 4, type: "SPEAKING_AUDIO", prompt: "Record your 2-minute Part 2 response based on the cue card above.", points: 9 },
    ],
  },
  {
    title: "Speaking Part 3 — Two-Way Discussion",
    instructions: "Give extended, well-supported answers (45–60 seconds each).",
    promptMeta: { part: 3, prepSec: 0, talkSec: 60 },
    questions: [
      { questionNumber: 5, type: "SPEAKING_AUDIO", prompt: "Why do you think practical skills are sometimes undervalued compared to academic qualifications?", points: 9 },
      { questionNumber: 6, type: "SPEAKING_AUDIO", prompt: "How might artificial intelligence change the types of skills young people need to learn?", points: 9 },
    ],
  },
];

export const TASK1_SVG_CHART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 380" width="720" height="380" font-family="system-ui, -apple-system, sans-serif">
  <rect width="720" height="380" fill="#ffffff" rx="12" stroke="#e2e8f0"/>
  <text x="36" y="36" font-size="16" font-weight="700" fill="#0f172a">Renewable Electricity Generation Share (2010–2024)</text>
  <text x="36" y="56" font-size="12" fill="#64748b">Percentage of total regional electricity output (%)</text>
  <g stroke="#e2e8f0" stroke-width="1">
    <line x1="64" y1="88" x2="676" y2="88"/>
    <line x1="64" y1="142" x2="676" y2="142"/>
    <line x1="64" y1="196" x2="676" y2="196"/>
    <line x1="64" y1="250" x2="676" y2="250"/>
    <line x1="64" y1="304" x2="676" y2="304"/>
  </g>
  <g font-size="11" fill="#64748b" text-anchor="end">
    <text x="56" y="92">40%</text>
    <text x="56" y="146">30%</text>
    <text x="56" y="200">20%</text>
    <text x="56" y="254">10%</text>
    <text x="56" y="308">0%</text>
  </g>
  <g font-size="11" fill="#475569" text-anchor="middle">
    <text x="90" y="326">2010</text>
    <text x="202" y="326">2014</text>
    <text x="314" y="326">2018</text>
    <text x="426" y="326">2020</text>
    <text x="538" y="326">2022</text>
    <text x="650" y="326">2024</text>
  </g>
  <!-- Hydro: 24, 23, 22, 21, 22, 21 -->
  <polyline fill="none" stroke="#1d4e89" stroke-width="3" points="90,174 202,180 314,185 426,190 538,185 650,190"/>
  <!-- Wind: 9, 14, 20, 24, 28, 33 -->
  <polyline fill="none" stroke="#0e7490" stroke-width="3" points="90,255 202,228 314,196 426,174 538,153 650,126"/>
  <!-- Solar: 2, 5, 11, 16, 22, 29 -->
  <polyline fill="none" stroke="#d97706" stroke-width="3" points="90,293 202,277 314,245 426,218 538,185 650,147"/>
  <g fill="#ffffff" stroke-width="2.5">
    <circle cx="90" cy="174" r="4" stroke="#1d4e89"/><circle cx="202" cy="180" r="4" stroke="#1d4e89"/>
    <circle cx="314" cy="185" r="4" stroke="#1d4e89"/><circle cx="426" cy="190" r="4" stroke="#1d4e89"/>
    <circle cx="538" cy="185" r="4" stroke="#1d4e89"/><circle cx="650" cy="190" r="4" stroke="#1d4e89"/>
    <circle cx="90" cy="255" r="4" stroke="#0e7490"/><circle cx="202" cy="228" r="4" stroke="#0e7490"/>
    <circle cx="314" cy="196" r="4" stroke="#0e7490"/><circle cx="426" cy="174" r="4" stroke="#0e7490"/>
    <circle cx="538" cy="153" r="4" stroke="#0e7490"/><circle cx="650" cy="126" r="4" stroke="#0e7490"/>
    <circle cx="90" cy="293" r="4" stroke="#d97706"/><circle cx="202" cy="277" r="4" stroke="#d97706"/>
    <circle cx="314" cy="245" r="4" stroke="#d97706"/><circle cx="426" cy="218" r="4" stroke="#d97706"/>
    <circle cx="538" cy="185" r="4" stroke="#d97706"/><circle cx="650" cy="147" r="4" stroke="#d97706"/>
  </g>
  <g transform="translate(210, 352)" font-size="12" fill="#334155">
    <line x1="0" y1="-4" x2="18" y2="-4" stroke="#1d4e89" stroke-width="3"/><text x="24" y="0">Hydro</text>
    <line x1="90" y1="-4" x2="108" y2="-4" stroke="#0e7490" stroke-width="3"/><text x="114" y="0">Wind</text>
    <line x1="180" y1="-4" x2="198" y2="-4" stroke="#d97706" stroke-width="3"/><text x="204" y="0">Solar</text>
  </g>
</svg>`;

export type Locale = "en" | "vi";

export interface Messages {
  common: {
    cancel: string;
    save: string;
    create: string;
    edit: string;
    delete: string;
    import: string;
    exportCsv: string;
    printSheet: string;
    back: string;
    search: string;
    close: string;
    undo: string;
    all: string;
    signIn: string;
    signOut: string;
    getStarted: string;
    students: string;
    loading: string;
  };
  roles: {
    ADMIN: string;
    TEACHER: string;
    STUDENT: string;
    workspaceAdmin: string;
    workspaceTeacher: string;
    workspaceStudent: string;
  };
  nav: {
    dashboard: string;
    classrooms: string;
    exercises: string;
    grading: string;
    ielts: string;
    vocab: string;
    materials: string;
    progress: string;
    admin: string;
    notifications: string;
    markAllRead: string;
    allCaughtUp: string;
    switchToDark: string;
    switchToLight: string;
    languageLabel: string;
  };
  status: {
    IN_PROGRESS: string;
    SUBMITTED: string;
    IN_REVIEW: string;
    GRADED: string;
    REVISION_REQUESTED: string;
    PUBLISHED: string;
    DRAFT: string;
    TODO: string;
  };
  auth: {
    welcomeBack: string;
    signInSubtitle: string;
    emailLabel: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    signingIn: string;
    newStudent: string;
    createAccount: string;
    setupTitle: string;
    setupSubtitle: string;
    setupButton: string;
    creatingAdmin: string;
    registerTitle: string;
    registerSubtitle: string;
    fullName: string;
    fullNamePlaceholder: string;
    passwordRule: string;
    createPasswordPlaceholder: string;
    creatingAccount: string;
    alreadyHaveAccount: string;
    registrationDisabled: string;
    backToSignIn: string;
  };
  landing: {
    eyebrow: string;
    title: string;
    subtitle: string;
    setupNote: string;
    setupCta: string;
    createStudent: string;
    classroomsTitle: string;
    classroomsDesc: string;
    exercisesTitle: string;
    exercisesDesc: string;
    vocabTitle: string;
    vocabDesc: string;
    overall: string;
  };
  dashboard: {
    welcomeTeacher: string;
    teacherSubtitle: string;
    newExercise: string;
    openGradingQueue: string;
    activeClassrooms: string;
    pendingGrading: string;
    avgOverallBand: string;
    exerciseLibrary: string;
    needsFeedback: string;
    viewAll: string;
    allGraded: string;
    yourClassrooms: string;
    manageAll: string;
    cohortAverages: string;
    cohortAveragesSub: string;
    hiStudent: string;
    studentSubtitle: string;
    studentSubtitleGeneral: string;
    joinClassroom: string;
    startIeltsPractice: string;
    latestOverallBand: string;
    enrolledClassrooms: string;
    ieltsAttempts: string;
    returnedFeedback: string;
    bandTrajectory: string;
    bandTrajectorySub: string;
    recentIeltsReports: string;
    noIeltsYet: string;
    upcomingWork: string;
    joinHint: string;
    latestGradedFeedback: string;
    noFeedbackYet: string;
  };
  classrooms: {
    eyebrow: string;
    title: string;
    subtitle: string;
    joinWithCode: string;
    newClassroom: string;
    createClassroom: string;
    classroomTitle: string;
    joinCode: string;
    csvExport: string;
    qrCode: string;
    streamAndWork: string;
    analytics: string;
    settings: string;
    noClassrooms: string;
    calendar: string;
    calendarTitle: string;
    calendarSub: string;
    overdue: string;
    thisWeek: string;
    upcoming: string;
    past: string;
    noDeadlines: string;
    bulkEnroll: string;
    bulkEnrollTitle: string;
    bulkEnrollSub: string;
    bulkEnrollPlaceholder: string;
    enrollNow: string;
    createdAccountsNote: string;
    copyCredentials: string;
    commentsLabel: string;
    addCommentPlaceholder: string;
    postComment: string;
    noCommentsYet: string;
    shareMaterialPrefix: string;
    ieltsClassToggle: string;
    ieltsClassBadge: string;
    generalClassLabel: string;
  };
  vocab: {
    eyebrow: string;
    title: string;
    subtitle: string;
    importDeck: string;
    createDeck: string;
    dueForReview: string;
    scheduledByFsrs: string;
    totalCards: string;
    mastered: string;
    masteredPct: string;
    dueShort: string;
    cardsUnit: string;
    decksUnit: string;
    masteredHint: string;
    reviews7d: string;
    heatmapTitle: string;
    totalReviewsLabel: string;
    currentStreak: string;
    bestStreak: string;
    less: string;
    more: string;
    searchDecks: string;
    manage: string;
    study: string;
    backToStudio: string;
    ukVoice: string;
    usVoice: string;
    importFlashcards: string;
    quickAddCard: string;
    addCard: string;
    cardsInDeck: string;
    term: string;
    partOfSpeech: string;
    definition: string;
    exampleSentence: string;
    editCard: string;
    saveChanges: string;
    modeFlashcards: string;
    modeFlashcardsDesc: string;
    modeLearn: string;
    modeLearnDesc: string;
    modeLearnMeta: string;
    modeMatch: string;
    modeMatchDesc: string;
    modeDictation: string;
    modeDictationDesc: string;
    modeDictationMeta: string;
    bestLabel: string;
    noRecordYet: string;
    stateNew: string;
    stateLearning: string;
    stateReview: string;
    stateRelearning: string;
    newToday: string;
    cardsRemaining: string;
    reviewed: string;
    showAnswer: string;
    clickToFlip: string;
    clickToFlipReverse: string;
    listen: string;
    dictationPrompt: string;
    showHint: string;
    hideHint: string;
    typeWhatYouHeard: string;
    exactMatch: string;
    spellingLabel: string;
    checkBtn: string;
    nextBtn: string;
    newRound: string;
    beatYourTime: string;
    runAgain: string;
    practiceAgain: string;
    typedRecall: string;
    multipleChoice: string;
    termLabel: string;
    definitionLabel: string;
    correctLabel: string;
    correctBang: string;
    correctTermIs: string;
    nextReviewLabel: string;
    retryLater: string;
    extraNewCardsLabel: string;
    typeMatchingTerm: string;
    learnComplete: string;
    dictationComplete: string;
    matchedIn: string;
    bestAccuracy: string;
    termToDef: string;
    defToTerm: string;
    shortcutHint: string;
    daysShort: string;
    reviewUnit: string;
    undoLast: string;
    noCardsTitle: string;
    addOrImportLink: string;
    again: string;
    hard: string;
    good: string;
    easy: string;
    sessionComplete: string;
    sessionCompleteDesc: string;
    dailyGoalComplete: string;
    practiceAllAgain: string;
    playMatchGame: string;
    importModalTitle: string;
    importModalTitleDeck: string;
    importModalSubtitle: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    copyPaste: string;
    trySample: string;
    file: string;
    newDeckTitle: string;
    betweenTermDef: string;
    betweenCards: string;
    tab: string;
    comma: string;
    newLine: string;
    semicolon: string;
    nothingPasted: string;
    cardsReady: string;
    livePreview: string;
    importing: string;
    createDeckModalTitle: string;
    createDeckModalSub: string;
    deckTitle: string;
    topicTag: string;
    level: string;
    description: string;
    visibility: string;
    classroom: string;
    shareWithClassroom: string;
    privateDeck: string;
    noDecksFound: string;
    noDecksDesc: string;
    studentProgressTab: string;
    studentProgressSub: string;
    noStudentActivity: string;
    colStudent: string;
    colMastered: string;
    colDue: string;
    colLast7d: string;
    colLastStudied: string;
    colMatchBest: string;
    colDictationBest: string;
    neverStudied: string;
    mostMissedWords: string;
    mostMissedWordsSub: string;
    noMissedWords: string;
    colMissed: string;
    colMissRate: string;
    vocabOverviewTitle: string;
    vocabOverviewSub: string;
    activeLearners7d: string;
    avgMastered: string;
    colStreak: string;
    reviewAllDue: string;
    hardestWords: string;
    modeCloze: string;
    modeClozeDesc: string;
    clozeQuizSheet: string;
    answerKey: string;
    showAnswerKey: string;
    hideAnswerKey: string;
    searchCards: string;
    filterAll: string;
    filterNew: string;
    filterLearning: string;
    filterMastered: string;
    clozeComplete: string;
    fillBlankPrompt: string;
    noClozeSentences: string;
    publicTemplate: string;
    deckSettings: string;
    deckSettingsSub: string;
    dailyNewCards: string;
    deleteDeck: string;
    deleteDeckConfirmTitle: string;
    deleteDeckConfirmBody: string;
    confirmDeleteDeck: string;
    deckSaved: string;
    defaultDeckDesc: string;
    selectClassroomError: string;
    deckSettingsSaveError: string;
    deckDeleteError: string;
  };
  ielts: {
    eyebrow: string;
    title: string;
    subtitle: string;
    createMockTest: string;
    openTestLobby: string;
    attemptHistory: string;
    editTestAudio: string;
    minsUnit: string;
    skillsUnit: string;
    totalAttemptsUnit: string;
    academicModule: string;
    generalModule: string;
    itemsUnit: string;
    examModeShort: string;
    practiceModeShort: string;
    playsOnce: string;
    skillListening: string;
    skillReading: string;
    skillWriting: string;
    skillSpeaking: string;
    preTestCheck: string;
    selectMode: string;
    examMode: string;
    examModeDesc: string;
    practiceMode: string;
    practiceModeDesc: string;
    soundMicCheck: string;
    playChime: string;
    testMic: string;
    speakerPrompt: string;
    speakerReady: string;
    micPrompt: string;
    micReady: string;
    micDenied: string;
    beginExam: string;
    beginPractice: string;
    submit: string;
    notes: string;
    flag: string;
    flagged: string;
    answered: string;
    keepWorking: string;
    submitFinal: string;
    reviewSubmitTitle: string;
    reviewSubmitSub: string;
    keyboardShortcuts: string;
    shortcutsSub: string;
    filterAll: string;
    filterWrong: string;
    filterFlagged: string;
    showTranscript: string;
    hideTranscript: string;
    writingChecklist: string;
    checkAnsweredParts: string;
    checkParagraphs: string;
    checkSpelling: string;
    targetWords: string;
    ieltsLockedTitle: string;
    ieltsLockedBody: string;
    joinIeltsClass: string;
    goToExercises: string;
  };
  materials: {
    eyebrow: string;
    title: string;
    subtitle: string;
    uploadBtn: string;
    uploadModalTitle: string;
    uploadModalSub: string;
    supportedHint: string;
    dropPrompt: string;
    changeFile: string;
    fileTooLarge: string;
    unsupportedType: string;
    titleLabel: string;
    descriptionLabel: string;
    topicLabel: string;
    visibilityLabel: string;
    allStudents: string;
    specificClassroom: string;
    classroomLabel: string;
    uploading: string;
    uploadSuccess: string;
    searchPlaceholder: string;
    allTypes: string;
    typeDocument: string;
    typeImage: string;
    typeAudio: string;
    typeVideo: string;
    allClassrooms: string;
    preview: string;
    download: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    emptyTitle: string;
    emptyDescTeacher: string;
    emptyDescStudent: string;
    sharedWithAll: string;
    uploadedBy: string;
    openInNewTab: string;
    previewUnavailable: string;
    editMaterial: string;
    saveMaterial: string;
    materialUpdated: string;
    shareToClass: string;
    sharedToClass: string;
  };
  profile: {
    eyebrow: string;
    myProfile: string;
    studentProfile: string;
    teacherProfile: string;
    adminProfile: string;
    uploadPhoto: string;
    changePhoto: string;
    removePhoto: string;
    avatarTooLarge: string;
    avatarInvalidType: string;
    avatarUpdated: string;
    avatarRemoved: string;
    bioLabel: string;
    bioPlaceholder: string;
    bioPlaceholderStaff: string;
    noBioYet: string;
    saveBio: string;
    bioSaved: string;
    joinedOn: string;
    enrolledIn: string;
    overallProgress: string;
    bestOverallBand: string;
    mockExams: string;
    vocabMastered: string;
    gradedExercises: string;
    bandTrajectory: string;
    skillBalance: string;
    vocabActivity: string;
    recentExams: string;
    noExamsYet: string;
    recentExercises: string;
    noExercisesYet: string;
    accessDeniedTitle: string;
    accessDeniedBody: string;
    backToDashboard: string;
    teachingOverview: string;
    platformOverview: string;
    classroomsTaught: string;
    totalStudents: string;
    pendingGrading: string;
    exercisesCreated: string;
    testsCreated: string;
    materialsShared: string;
    vocabDecks: string;
    totalUsers: string;
    activeClassrooms: string;
    noClassroomsYet: string;
    noChartData: string;
    testLabel: string;
    targetBandLabel: string;
    targetBandPlaceholder: string;
    saveGoal: string;
    goalSaved: string;
    goalGap: string;
    goalReached: string;
  };
  exercises: {
    eyebrow: string;
    title: string;
    subtitle: string;
    newExercise: string;
    emptyTitle: string;
    emptyDesc: string;
    createExercise: string;
    searchPlaceholder: string;
    duplicate: string;
    duplicating: string;
    assign: string;
    assignModalTitle: string;
    assignSuccess: string;
    questionsUnit: string;
    assignedUnit: string;
    worksheet: string;
    kindAssignment: string;
    kindExam: string;
    kindLabel: string;
    studentTitle: string;
    studentSubtitle: string;
    studentEmptyTitle: string;
    studentEmptyDesc: string;
    openAction: string;
    viewFeedback: string;
    continueWork: string;
  };
  grading: {
    eyebrow: string;
    title: string;
    subtitle: string;
    pending: string;
    inReview: string;
    graded: string;
    searchPlaceholder: string;
    emptyQueue: string;
    snippetBank: string;
    saveSnippet: string;
    snippetTitlePlaceholder: string;
    noSnippetsYet: string;
    comparePrevDraft: string;
    hideDiff: string;
    prevAttemptLabel: string;
    voiceReply: string;
    recordReply: string;
    stopReply: string;
    replyAttached: string;
  };
  progress: {
    eyebrow: string;
    title: string;
    subtitle: string;
    bestOverallBand: string;
    completedMockExams: string;
    gradedExercises: string;
    bandTrajectory: string;
    skillRadar: string;
    mockExamHistory: string;
  };
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    common: {
      cancel: "Cancel",
      save: "Save",
      create: "Create",
      edit: "Edit",
      delete: "Delete",
      import: "Import",
      exportCsv: "Export CSV",
      printSheet: "Print Sheet",
      back: "Back",
      search: "Search",
      close: "Close",
      undo: "Undo",
      all: "ALL",
      signIn: "Sign in",
      signOut: "Sign out",
      getStarted: "Get started",
      students: "students",
      loading: "Loading",
    },
    roles: {
      ADMIN: "ADMIN",
      TEACHER: "TEACHER",
      STUDENT: "STUDENT",
      workspaceAdmin: "Administrator Console",
      workspaceTeacher: "Instructor Workspace",
      workspaceStudent: "Student Learning Hub",
    },
    nav: {
      dashboard: "Dashboard",
      classrooms: "Classrooms",
      exercises: "Exercises",
      grading: "Grading Queue",
      ielts: "IELTS Practice",
      vocab: "Vocabulary",
      materials: "Materials",
      progress: "My Progress",
      admin: "Admin Console",
      notifications: "Notifications",
      markAllRead: "Mark all read",
      allCaughtUp: "You're all caught up.",
      switchToDark: "Switch to dark mode",
      switchToLight: "Switch to light mode",
      languageLabel: "Switch language",
    },
    status: {
      IN_PROGRESS: "In Progress",
      SUBMITTED: "Pending Grading",
      IN_REVIEW: "In Review",
      GRADED: "Graded",
      REVISION_REQUESTED: "Revision Requested",
      PUBLISHED: "Published",
      DRAFT: "Draft",
      TODO: "To do",
    },
    auth: {
      welcomeBack: "Welcome back",
      signInSubtitle: "Sign in to access your English classrooms and IELTS Practice.",
      emailLabel: "Email address",
      passwordLabel: "Password",
      passwordPlaceholder: "Enter your password",
      signingIn: "Signing in...",
      newStudent: "New student?",
      createAccount: "Create an account",
      setupTitle: "Set up administrator",
      setupSubtitle: "Create the first administrator account to begin using the LMS.",
      setupButton: "Create Admin Account",
      creatingAdmin: "Creating administrator...",
      registerTitle: "Create student account",
      registerSubtitle: "Join your teacher's classroom with a code and track your progress.",
      fullName: "Full name",
      fullNamePlaceholder: "Alex Morgan",
      passwordRule: "At least 8 characters",
      createPasswordPlaceholder: "Create a strong password",
      creatingAccount: "Creating account...",
      alreadyHaveAccount: "Already have an account?",
      registrationDisabled:
        "Public student self-registration is currently disabled. Please ask your teacher or administrator to create your account.",
      backToSignIn: "← Back to sign in",
    },
    landing: {
      eyebrow: "English Learning Platform",
      title: "Teach, practice, and track progress in one calm workspace.",
      subtitle:
        "Organize classrooms, assign exercises and exams, share vocabulary decks, and review student work.",
      setupNote:
        "This installation is ready. Create your administrator account to set up classrooms, teachers, and students.",
      setupCta: "Set Up Administrator",
      createStudent: "Create Student Account",
      classroomsTitle: "Classrooms",
      classroomsDesc: "Invite students with a code or QR link and manage courses clearly.",
      exercisesTitle: "Exercises & Exams",
      exercisesDesc: "Create assignments, exams, and IELTS practice with detailed feedback.",
      vocabTitle: "Vocabulary",
      vocabDesc: "Share flashcard decks with pronunciation and spaced review schedules.",
      overall: "Overall",
    },
    dashboard: {
      welcomeTeacher: "Welcome back",
      teacherSubtitle:
        "Track pending essays, manage English cohorts, and monitor average IELTS bands.",
      newExercise: "New Exercise",
      openGradingQueue: "Open Grading Queue",
      activeClassrooms: "Active Classrooms",
      pendingGrading: "Pending Grading",
      avgOverallBand: "Average Overall Band",
      exerciseLibrary: "Exercise Library",
      needsFeedback: "Needs Your Feedback",
      viewAll: "View all",
      allGraded: "Every submission has been graded. Great work!",
      yourClassrooms: "Your Classrooms",
      manageAll: "Manage all",
      cohortAverages: "Cohort IELTS Averages",
      cohortAveragesSub: "Mean band scores across all graded mock exams.",
      hiStudent: "Hi",
      studentSubtitle:
        "Jump into assigned exercises, practice full IELTS mock tests, and review teacher feedback.",
      studentSubtitleGeneral:
        "Jump into assigned exercises and exams, study vocabulary, and review teacher feedback.",
      joinClassroom: "Join Classroom",
      startIeltsPractice: "Start IELTS Practice",
      latestOverallBand: "Latest Overall Band",
      enrolledClassrooms: "Enrolled Classrooms",
      ieltsAttempts: "IELTS Attempts",
      returnedFeedback: "Returned Feedback",
      bandTrajectory: "Band Score Trajectory",
      bandTrajectorySub: "Track how your four IELTS skills improve across completed mock exams.",
      recentIeltsReports: "Recent IELTS Reports",
      noIeltsYet: "You haven't taken an IELTS mock test yet. Visit IELTS Practice to begin.",
      upcomingWork: "Upcoming Work",
      joinHint: "Join a classroom using code IELTS7 to see assigned work.",
      latestGradedFeedback: "Latest Graded Feedback",
      noFeedbackYet: "Graded exercises and teacher notes will appear here.",
    },
    classrooms: {
      eyebrow: "Cohorts & Roster",
      title: "Classrooms",
      subtitle: "Manage English cohorts, share join codes or QR posters, and assign exercises.",
      joinWithCode: "Join with Code",
      newClassroom: "New Classroom",
      createClassroom: "Create Classroom",
      classroomTitle: "Classroom Title",
      joinCode: "Code",
      csvExport: "CSV Export",
      qrCode: "QR Code",
      streamAndWork: "Stream & Work",
      analytics: "Analytics",
      settings: "Settings",
      noClassrooms: "No classrooms yet.",
      calendar: "Calendar",
      calendarTitle: "Assignment Calendar",
      calendarSub: "Track exercise and IELTS mock test deadlines in one agenda.",
      overdue: "Overdue",
      thisWeek: "Due This Week",
      upcoming: "Upcoming",
      past: "Earlier",
      noDeadlines: "No scheduled deadlines yet.",
      bulkEnroll: "Bulk Enroll",
      bulkEnrollTitle: "Bulk Enroll Students",
      bulkEnrollSub: "Paste one student per line (Name, email).",
      bulkEnrollPlaceholder: "Minh Nguyen, minh@school.edu\nElena Morales, elena@school.edu",
      enrollNow: "Enroll Students",
      createdAccountsNote: "New accounts created — copy these temporary passwords now:",
      copyCredentials: "Copy All",
      commentsLabel: "Replies",
      addCommentPlaceholder: "Ask a question or post a reply...",
      postComment: "Reply",
      noCommentsYet: "No replies yet.",
      shareMaterialPrefix: "New material shared",
      ieltsClassToggle: "IELTS class (unlocks IELTS Practice for enrolled students)",
      ieltsClassBadge: "IELTS",
      generalClassLabel: "General English",
    },
    vocab: {
      eyebrow: "Smart Review · Pronunciation",
      title: "Vocabulary",
      subtitle:
        "Master IELTS collocations and academic terms with flashcards, quizzes, matching games, and listening practice.",
      importDeck: "Import Deck",
      createDeck: "Create Deck",
      dueForReview: "Due Today",
      scheduledByFsrs: "Ready to review now",
      totalCards: "Total Cards",
      mastered: "Mastered",
      masteredPct: "mastered",
      dueShort: "due",
      cardsUnit: "cards",
      decksUnit: "decks",
      masteredHint: "Well-remembered words",
      reviews7d: "Last 7 Days",
      heatmapTitle: "12-Week Study Activity",
      totalReviewsLabel: "total reviews",
      currentStreak: "day streak",
      bestStreak: "best",
      less: "Less",
      more: "More",
      searchDecks: "Search decks...",
      manage: "Manage",
      study: "Study",
      backToStudio: "Back to Vocabulary",
      ukVoice: "UK Voice",
      usVoice: "US Voice",
      importFlashcards: "Import Flashcards",
      quickAddCard: "Quick Add Flashcard",
      addCard: "Add Card",
      cardsInDeck: "Cards in This Deck",
      term: "Term",
      partOfSpeech: "Part of Speech",
      definition: "Definition",
      exampleSentence: "Example sentence",
      editCard: "Edit Flashcard",
      saveChanges: "Save Changes",
      modeFlashcards: "Flashcards",
      modeFlashcardsDesc: "Smart review schedule that shows words right before you forget.",
      modeLearn: "Learn",
      modeLearnDesc: "Multiple choice and typing that automatically schedule your next review.",
      modeLearnMeta: "Quiz & Typing",
      modeMatch: "Match Game",
      modeMatchDesc: "Race the clock matching pairs of terms and definitions.",
      modeDictation: "Dictation",
      modeDictationDesc: "Listen to UK or US pronunciation and type the spelling.",
      modeDictationMeta: "Listening Practice",
      bestLabel: "Best",
      noRecordYet: "No record yet",
      stateNew: "New",
      stateLearning: "Learning",
      stateReview: "Review",
      stateRelearning: "Relearning",
      newToday: "New today",
      cardsRemaining: "remaining",
      reviewed: "reviewed",
      showAnswer: "Show Answer (Space)",
      clickToFlip: "Click card or press Space to reveal definition",
      clickToFlipReverse: "Click card or press Space to reveal term & pronunciation",
      listen: "Listen",
      dictationPrompt: "Click to listen, then type the exact spelling.",
      showHint: "Show definition hint",
      hideHint: "Hide hint",
      typeWhatYouHeard: "Type what you heard...",
      exactMatch: "Exact match!",
      spellingLabel: "Spelling",
      checkBtn: "Check",
      nextBtn: "Next →",
      newRound: "New Round",
      beatYourTime: "Beat Your Time",
      runAgain: "Run Again",
      practiceAgain: "Practice Again",
      typedRecall: "Typed Recall",
      multipleChoice: "Multiple Choice",
      termLabel: "Term",
      definitionLabel: "Definition",
      correctLabel: "correct",
      correctBang: "Correct!",
      correctTermIs: "Correct term",
      nextReviewLabel: "Next review",
      retryLater: "Will return shortly",
      extraNewCardsLabel: "Study Extra New Cards",
      typeMatchingTerm: "Type the matching English term...",
      learnComplete: "Round Complete!",
      dictationComplete: "Dictation Complete!",
      matchedIn: "Matched in",
      bestAccuracy: "Best accuracy",
      termToDef: "Term → Def",
      defToTerm: "Def → Term",
      shortcutHint: "Space: flip · A: audio · 1–4: rate",
      daysShort: "d",
      reviewUnit: "reviews",
      undoLast: "Undo Last",
      noCardsTitle: "No cards in this deck yet",
      addOrImportLink: "Add or import flashcards →",
      again: "Again",
      hard: "Hard",
      good: "Good",
      easy: "Easy",
      sessionComplete: "Session Complete!",
      sessionCompleteDesc: "Great work! Come back when more words are ready to review.",
      dailyGoalComplete: "Daily Goal Complete!",
      practiceAllAgain: "Practice All Again",
      playMatchGame: "Play Match Game →",
      importModalTitle: "Import flashcards",
      importModalTitleDeck: "Import flashcard deck",
      importModalSubtitle: "Follow the three steps, then paste your cards into the box.",
      step1Title: "Make sure that the set you want to import is in your own library.",
      step1Desc: "If it isn't, click the \"Save and edit\" button to bring it over.",
      step2Title: "Click the three dot menu button on the flashcard set, then click \"Export\".",
      step2Desc: "You should see a pop-up open with delimiters matching our options on the right.",
      step3Title: "Copy the text provided and paste it in the input field to the right.",
      step3Desc: "Click Import to add your new flashcards to VibeLMS.",
      copyPaste: "Copy / Paste",
      trySample: "Try sample",
      file: "File",
      newDeckTitle: "New Deck Title",
      betweenTermDef: "Between term and definition",
      betweenCards: "Between cards",
      tab: "Tab",
      comma: "Comma",
      newLine: "New line",
      semicolon: "Semicolon",
      nothingPasted: "Nothing pasted yet",
      cardsReady: "flashcards ready",
      livePreview: "Live Preview",
      importing: "Importing...",
      createDeckModalTitle: "Create Vocabulary Deck",
      createDeckModalSub: "Add cards manually or import straight from Quizlet TSV, CSV, or JSON.",
      deckTitle: "Deck title",
      topicTag: "Topic tag",
      level: "Level",
      description: "Description",
      visibility: "Visibility",
      classroom: "Classroom",
      shareWithClassroom: "Share with Classroom",
      privateDeck: "Private",
      noDecksFound: "No vocabulary decks found",
      noDecksDesc:
        "Create your first deck or capture highlighted words directly during IELTS Practice Mode.",
      studentProgressTab: "Student Progress",
      studentProgressSub: "Track mastery, due cards, recent reviews, and best game scores for this deck.",
      noStudentActivity: "No enrolled students have studied this deck yet.",
      colStudent: "Student",
      colMastered: "Mastered",
      colDue: "Due",
      colLast7d: "Last 7d",
      colLastStudied: "Last Studied",
      colMatchBest: "Match Best",
      colDictationBest: "Dictation Best",
      neverStudied: "Not started",
      mostMissedWords: "Most Missed Words",
      mostMissedWordsSub: "Words students answered incorrectly most often in this deck.",
      noMissedWords: "No missed words recorded yet.",
      colMissed: "Missed",
      colMissRate: "Miss Rate",
      vocabOverviewTitle: "Vocabulary Progress",
      vocabOverviewSub: "Across classroom decks and shared study templates.",
      activeLearners7d: "Active Learners (7d)",
      avgMastered: "Avg Mastered / Student",
      colStreak: "Streak",
      reviewAllDue: "Review All Due",
      hardestWords: "Hardest Words",
      modeCloze: "Fill in the Blank",
      modeClozeDesc: "Complete real example sentences using the target vocabulary.",
      clozeQuizSheet: "Quiz Sheet",
      answerKey: "Answer Key",
      showAnswerKey: "Show Answer Key",
      hideAnswerKey: "Hide Answer Key",
      searchCards: "Search cards...",
      filterAll: "All",
      filterNew: "New",
      filterLearning: "Learning",
      filterMastered: "Mastered",
      clozeComplete: "Fill-in-the-Blank Complete!",
      fillBlankPrompt: "Type the missing word from the sentence.",
      noClozeSentences: "Add example sentences to your cards to practice fill-in-the-blank.",
      publicTemplate: "All Learners",
      deckSettings: "Deck Settings",
      deckSettingsSub: "Update deck details, sharing, and daily pace.",
      dailyNewCards: "Daily new cards",
      deleteDeck: "Delete Deck",
      deleteDeckConfirmTitle: "Delete this deck?",
      deleteDeckConfirmBody: "This removes the deck and all flashcards in it permanently.",
      confirmDeleteDeck: "Yes, Delete Deck",
      deckSaved: "Deck settings saved.",
      defaultDeckDesc: "Curated vocabulary flashcard set.",
      selectClassroomError: "Please choose a classroom to share this deck with.",
      deckSettingsSaveError: "Unable to save deck settings.",
      deckDeleteError: "Unable to delete deck.",
    },
    ielts: {
      eyebrow: "Computer-Delivered IELTS Practice",
      title: "IELTS Practice",
      subtitle:
        "Full 4-skill Academic and General Training tests with official IELTS band scoring, Exam Mode, and flexible Practice Mode.",
      createMockTest: "Create Mock Test",
      openTestLobby: "Open Test Lobby",
      attemptHistory: "Your Attempt History",
      editTestAudio: "Edit Test & Audio",
      minsUnit: "mins",
      skillsUnit: "skills",
      totalAttemptsUnit: "attempts",
      academicModule: "Academic",
      generalModule: "General Training",
      itemsUnit: "items",
      examModeShort: "Exam Mode",
      practiceModeShort: "Practice Mode",
      playsOnce: "Plays once",
      skillListening: "Listening",
      skillReading: "Reading",
      skillWriting: "Writing",
      skillSpeaking: "Speaking",
      preTestCheck: "Pre-Test Check & Rules",
      selectMode: "1. Select Test Mode",
      examMode: "Exam Mode",
      examModeDesc:
        "Timed exam with automatic submit when time runs out, and Listening audio plays once like the real test.",
      practiceMode: "Practice Mode",
      practiceModeDesc:
        "Untimed with pauseable/seekable Listening audio and flexible section order.",
      soundMicCheck: "2. Sound & Microphone Check",
      playChime: "Play Chime",
      testMic: "Test Mic",
      speakerPrompt: "Test your headphones/speakers",
      speakerReady: "Speaker check complete",
      micPrompt: "Check Speaking microphone",
      micReady: "Microphone active",
      micDenied: "Mic unavailable (file upload fallback enabled)",
      beginExam: "Begin Timed Exam →",
      beginPractice: "Begin Practice Session →",
      submit: "Submit",
      notes: "Notes",
      flag: "Flag",
      flagged: "Flagged",
      answered: "answered",
      keepWorking: "Keep Working",
      submitFinal: "Submit Final Answers",
      reviewSubmitTitle: "Review & Submit IELTS Test",
      reviewSubmitSub: "Check your completion across all sections before finalizing.",
      keyboardShortcuts: "Keyboard Shortcuts",
      shortcutsSub: "Navigate calmly during Reading & Listening without leaving the keyboard.",
      filterAll: "All",
      filterWrong: "Wrong Only",
      filterFlagged: "Flagged",
      showTranscript: "Show Transcript",
      hideTranscript: "Hide Transcript",
      writingChecklist: "Pre-Submit Checklist",
      checkAnsweredParts: "Addressed all parts of the prompt",
      checkParagraphs: "Organized ideas into clear paragraphs",
      checkSpelling: "Checked grammar and spelling",
      targetWords: "target words",
      ieltsLockedTitle: "IELTS Practice is for IELTS Classes",
      ieltsLockedBody: "Join an IELTS classroom using a code or QR from your teacher to unlock full mock tests. In the meantime, check your assigned exercises and exams.",
      joinIeltsClass: "Join a Classroom",
      goToExercises: "Go to Exercises",
    },
    materials: {
      eyebrow: "Shared Library",
      title: "Materials",
      subtitle: "Documents, photos, audio recordings, and video lessons shared across your classes.",
      uploadBtn: "Upload Material",
      uploadModalTitle: "Upload Learning Material",
      uploadModalSub: "Share a file with all learners or a specific classroom.",
      supportedHint: "Documents, photos, audio, or video",
      dropPrompt: "Drop a file here or click to browse",
      changeFile: "Change file",
      fileTooLarge: "This file is too large (limit: {max} MB).",
      unsupportedType: "Unsupported file format.",
      titleLabel: "Title",
      descriptionLabel: "Description (optional)",
      topicLabel: "Topic",
      visibilityLabel: "Who can view",
      allStudents: "All classes",
      specificClassroom: "Specific classroom",
      classroomLabel: "Classroom",
      uploading: "Uploading...",
      uploadSuccess: "Material uploaded!",
      searchPlaceholder: "Search materials...",
      allTypes: "All",
      typeDocument: "Documents",
      typeImage: "Photos",
      typeAudio: "Audio",
      typeVideo: "Videos",
      allClassrooms: "All classes",
      preview: "Preview",
      download: "Download",
      deleteConfirmTitle: "Delete Material?",
      deleteConfirmBody: "This permanently removes the file for all students.",
      emptyTitle: "No materials yet",
      emptyDescTeacher: "Upload slides, worksheets, photos, audio tracks, or short videos for your students.",
      emptyDescStudent: "Your teachers haven't shared any materials yet.",
      sharedWithAll: "All classes",
      uploadedBy: "By",
      openInNewTab: "Open file",
      previewUnavailable: "Preview is not available for this file type. Download it to view.",
      editMaterial: "Edit Material",
      saveMaterial: "Save Changes",
      materialUpdated: "Material updated!",
      shareToClass: "Share to class",
      sharedToClass: "Posted to classroom stream!",
    },
    profile: {
      eyebrow: "Profile",
      myProfile: "My Profile",
      studentProfile: "Student Profile",
      teacherProfile: "Teacher Profile",
      adminProfile: "Administrator Profile",
      uploadPhoto: "Upload photo",
      changePhoto: "Change photo",
      removePhoto: "Remove photo",
      avatarTooLarge: "This photo is too large (limit: 2 MB).",
      avatarInvalidType: "Please choose a valid photo.",
      avatarUpdated: "Profile photo updated!",
      avatarRemoved: "Profile photo removed.",
      bioLabel: "About me",
      bioPlaceholder: "Share a short bio, your target band, or learning goals...",
      bioPlaceholderStaff: "Share a short teaching bio, specialties, or office hours...",
      noBioYet: "No bio added yet.",
      saveBio: "Save bio",
      bioSaved: "Bio saved!",
      joinedOn: "Joined",
      enrolledIn: "Classrooms",
      overallProgress: "Overall Progress",
      bestOverallBand: "Best Overall Band",
      mockExams: "Completed Mock Exams",
      vocabMastered: "Words Mastered",
      gradedExercises: "Graded Exercises",
      bandTrajectory: "Band Score Trajectory",
      skillBalance: "Average Skill Balance",
      vocabActivity: "Vocabulary Activity",
      recentExams: "Mock Exam History",
      noExamsYet: "No mock exams taken yet.",
      recentExercises: "Graded Exercises",
      noExercisesYet: "No graded exercises yet.",
      accessDeniedTitle: "Private Profile",
      accessDeniedBody: "This profile is visible only to the student and their teachers.",
      backToDashboard: "Back to Dashboard",
      teachingOverview: "Teaching Overview",
      platformOverview: "Platform Overview",
      classroomsTaught: "Classrooms Taught",
      totalStudents: "Students",
      pendingGrading: "Pending Grading",
      exercisesCreated: "Exercises Created",
      testsCreated: "IELTS Tests Created",
      materialsShared: "Materials Uploaded",
      vocabDecks: "Vocabulary Decks",
      totalUsers: "Total Users",
      activeClassrooms: "Active Classrooms",
      noClassroomsYet: "No classrooms assigned yet.",
      noChartData: "Complete an IELTS mock test to see progress charts.",
      testLabel: "Test",
      targetBandLabel: "Target Band Goal",
      targetBandPlaceholder: "Select target band",
      saveGoal: "Save goal",
      goalSaved: "Target band updated!",
      goalGap: "to go",
      goalReached: "Goal reached!",
    },
    exercises: {
      eyebrow: "Curriculum Library",
      title: "Exercises",
      subtitle: "Create reusable drills, writing workshops, and worksheets to assign across classrooms.",
      newExercise: "New Exercise",
      emptyTitle: "Your exercise library is empty",
      emptyDesc: "Build your first drill, writing prompt, or import questions.",
      createExercise: "Create Exercise",
      searchPlaceholder: "Search exercises...",
      duplicate: "Duplicate",
      duplicating: "Copying...",
      assign: "Assign",
      assignModalTitle: "Assign to Classroom",
      assignSuccess: "Exercise assigned!",
      questionsUnit: "items",
      assignedUnit: "assigned",
      worksheet: "Worksheet",
      kindAssignment: "Assignment",
      kindExam: "Exam",
      kindLabel: "Type",
      studentTitle: "Assignments & Exams",
      studentSubtitle: "All non-IELTS coursework, quizzes, and exams assigned across your classrooms.",
      studentEmptyTitle: "No assignments or exams yet",
      studentEmptyDesc: "When your teacher assigns work in a classroom, it will appear here.",
      openAction: "Start",
      viewFeedback: "View Feedback",
      continueWork: "Continue",
    },
    grading: {
      eyebrow: "Instructor Studio",
      title: "Grading Queue",
      subtitle: "Filter, search, and grade student essays, speaking recordings, and mock exams.",
      pending: "Pending",
      inReview: "In Review",
      graded: "Graded",
      searchPlaceholder: "Search student or assignment...",
      emptyQueue: "Nothing in the queue matches this filter.",
      snippetBank: "Saved Snippets",
      saveSnippet: "Save Snippet",
      snippetTitlePlaceholder: "Snippet label (e.g. Article usage)",
      noSnippetsYet: "Save your frequent comments here to reuse in one click.",
      comparePrevDraft: "Compare Previous Draft",
      hideDiff: "Hide Comparison",
      prevAttemptLabel: "Previous Attempt",
      voiceReply: "Voice Reply",
      recordReply: "Record Voice Reply",
      stopReply: "Stop Recording",
      replyAttached: "Voice reply attached",
    },
    progress: {
      eyebrow: "Personal Analytics",
      title: "My Learning Progress",
      subtitle: "Track your IELTS band trajectory, skill balance, and graded classroom exercises.",
      bestOverallBand: "Best Overall Band",
      completedMockExams: "Completed Mock Exams",
      gradedExercises: "Graded Exercises",
      bandTrajectory: "Band Trajectory Over Time",
      skillRadar: "Average Skill Radar",
      mockExamHistory: "Mock Exam History",
    },
  },
  vi: {
    common: {
      cancel: "Hủy",
      save: "Lưu",
      create: "Tạo mới",
      edit: "Sửa",
      delete: "Xóa",
      import: "Nhập",
      exportCsv: "Xuất CSV",
      printSheet: "In phiếu từ",
      back: "Quay lại",
      search: "Tìm kiếm",
      close: "Đóng",
      undo: "Hoàn tác",
      all: "TẤT CẢ",
      signIn: "Đăng nhập",
      signOut: "Đăng xuất",
      getStarted: "Bắt đầu ngay",
      students: "học viên",
      loading: "Đang tải",
    },
    roles: {
      ADMIN: "QUẢN TRỊ",
      TEACHER: "GIÁO VIÊN",
      STUDENT: "HỌC VIÊN",
      workspaceAdmin: "Bảng Quản Trị Hệ Thống",
      workspaceTeacher: "Không Gian Giáo Viên",
      workspaceStudent: "Góc Học Tập Học Viên",
    },
    nav: {
      dashboard: "Trang chủ",
      classrooms: "Lớp học",
      exercises: "Bài tập",
      grading: "Hàng chờ chấm",
      ielts: "Luyện thi IELTS",
      vocab: "Từ vựng",
      materials: "Tài liệu",
      progress: "Tiến độ",
      admin: "Quản trị",
      notifications: "Thông báo",
      markAllRead: "Đánh dấu đã đọc",
      allCaughtUp: "Bạn đã xem hết thông báo.",
      switchToDark: "Chuyển sang giao diện tối",
      switchToLight: "Chuyển sang giao diện sáng",
      languageLabel: "Đổi ngôn ngữ",
    },
    status: {
      IN_PROGRESS: "Đang làm",
      SUBMITTED: "Chờ chấm",
      IN_REVIEW: "Đang xem xét",
      GRADED: "Đã chấm",
      REVISION_REQUESTED: "Cần sửa lại",
      PUBLISHED: "Đã phát hành",
      DRAFT: "Bản nháp",
      TODO: "Chưa làm",
    },
    auth: {
      welcomeBack: "Chào mừng trở lại",
      signInSubtitle: "Đăng nhập để vào lớp học tiếng Anh và phòng luyện thi IELTS.",
      emailLabel: "Địa chỉ email",
      passwordLabel: "Mật khẩu",
      passwordPlaceholder: "Nhập mật khẩu của bạn",
      signingIn: "Đang đăng nhập...",
      newStudent: "Học viên mới?",
      createAccount: "Tạo tài khoản",
      setupTitle: "Thiết lập quản trị viên",
      setupSubtitle: "Tạo tài khoản quản trị đầu tiên để bắt đầu sử dụng hệ thống.",
      setupButton: "Tạo tài khoản Quản trị",
      creatingAdmin: "Đang tạo tài khoản quản trị...",
      registerTitle: "Tạo tài khoản học viên",
      registerSubtitle: "Tham gia lớp học bằng mã mời và theo dõi tiến độ học tập của bạn.",
      fullName: "Họ và tên",
      fullNamePlaceholder: "Nguyễn Văn A",
      passwordRule: "Tối thiểu 8 ký tự",
      createPasswordPlaceholder: "Tạo mật khẩu mạnh",
      creatingAccount: "Đang tạo tài khoản...",
      alreadyHaveAccount: "Đã có tài khoản?",
      registrationDisabled:
        "Đăng ký tự do hiện đã được quản trị viên tạm tắt. Vui lòng liên hệ giáo viên hoặc quản trị viên để được cấp tài khoản.",
      backToSignIn: "← Quay lại đăng nhập",
    },
    landing: {
      eyebrow: "Nền tảng học tiếng Anh",
      title: "Giảng dạy, luyện tập và theo dõi tiến độ tại một nơi.",
      subtitle:
        "Quản lý lớp học, giao bài tập và bài kiểm tra, chia sẻ bộ từ vựng và nhận xét bài làm dễ dàng.",
      setupNote:
        "Hệ thống đã sẵn sàng. Hãy tạo tài khoản quản trị đầu tiên để bắt đầu thiết lập lớp học và người dùng.",
      setupCta: "Thiết lập Quản trị viên",
      createStudent: "Tạo tài khoản Học viên",
      classroomsTitle: "Lớp học",
      classroomsDesc: "Mời học viên bằng mã lớp hoặc mã QR và quản lý học phần gọn gàng.",
      exercisesTitle: "Bài tập & Kiểm tra",
      exercisesDesc: "Giao bài tập, bài kiểm tra và luyện thi IELTS kèm nhận xét chi tiết.",
      vocabTitle: "Từ vựng",
      vocabDesc: "Chia sẻ bộ thẻ từ vựng có phát âm và lịch ôn tập tự động.",
      overall: "Tổng điểm",
    },
    dashboard: {
      welcomeTeacher: "Chào mừng trở lại",
      teacherSubtitle: "Theo dõi bài chờ chấm, quản lý lớp học và xem điểm band IELTS trung bình.",
      newExercise: "Tạo bài tập",
      openGradingQueue: "Mở hàng chờ chấm",
      activeClassrooms: "Lớp học đang mở",
      pendingGrading: "Bài chờ chấm",
      avgOverallBand: "Band trung bình",
      exerciseLibrary: "Thư viện bài tập",
      needsFeedback: "Bài cần chấm gấp",
      viewAll: "Xem tất cả",
      allGraded: "Tất cả bài nộp đã được chấm xong. Tuyệt vời!",
      yourClassrooms: "Lớp học của bạn",
      manageAll: "Quản lý tất cả",
      cohortAverages: "Điểm trung bình IELTS",
      cohortAveragesSub: "Band trung bình trên các bài thi thử đã chấm.",
      hiStudent: "Xin chào",
      studentSubtitle: "Làm bài tập được giao, luyện thi thử IELTS đủ 4 kỹ năng và xem nhận xét từ giáo viên.",
      studentSubtitleGeneral: "Làm bài tập và đề kiểm tra được giao, ôn từ vựng và xem nhận xét từ giáo viên.",
      joinClassroom: "Vào lớp học",
      startIeltsPractice: "Bắt đầu luyện IELTS",
      latestOverallBand: "Band gần nhất",
      enrolledClassrooms: "Lớp đang tham gia",
      ieltsAttempts: "Lượt làm IELTS",
      returnedFeedback: "Bài đã chấm",
      bandTrajectory: "Biểu đồ tiến bộ Band",
      bandTrajectorySub: "Theo dõi sự tiến bộ của cả 4 kỹ năng qua từng bài thi thử.",
      recentIeltsReports: "Báo cáo IELTS gần đây",
      noIeltsYet: "Bạn chưa làm bài thi thử IELTS nào. Hãy vào mục Luyện thi IELTS để bắt đầu.",
      upcomingWork: "Bài tập sắp tới",
      joinHint: "Vào lớp bằng mã IELTS7 để xem danh sách bài tập được giao.",
      latestGradedFeedback: "Nhận xét mới nhất",
      noFeedbackYet: "Các bài tập đã chấm và ghi chú từ giáo viên sẽ hiện ở đây.",
    },
    classrooms: {
      eyebrow: "Lớp học & Danh sách",
      title: "Lớp học",
      subtitle: "Quản lý lớp tiếng Anh, chia sẻ mã mời hoặc mã QR và giao bài tập.",
      joinWithCode: "Vào lớp bằng mã",
      newClassroom: "Tạo lớp mới",
      createClassroom: "Tạo lớp học",
      classroomTitle: "Tên lớp học",
      joinCode: "Mã lớp",
      csvExport: "Xuất CSV",
      qrCode: "Mã QR",
      streamAndWork: "Bảng tin & Bài tập",
      analytics: "Thống kê",
      settings: "Cài đặt",
      noClassrooms: "Chưa có lớp học nào.",
      calendar: "Lịch hạn nộp",
      calendarTitle: "Lịch hạn bài tập",
      calendarSub: "Theo dõi hạn nộp bài tập và đề thi thử IELTS ở một nơi.",
      overdue: "Đã quá hạn",
      thisWeek: "Hạn tuần này",
      upcoming: "Sắp tới",
      past: "Trước đây",
      noDeadlines: "Chưa có hạn nộp nào.",
      bulkEnroll: "Thêm hàng loạt",
      bulkEnrollTitle: "Thêm nhiều học viên",
      bulkEnrollSub: "Dán mỗi học viên một dòng (Họ tên, email).",
      bulkEnrollPlaceholder: "Minh Nguyen, minh@school.edu\nElena Morales, elena@school.edu",
      enrollNow: "Thêm học viên",
      createdAccountsNote: "Đã tạo tài khoản mới — hãy sao chép mật khẩu tạm ngay:",
      copyCredentials: "Sao chép tất cả",
      commentsLabel: "Phản hồi",
      addCommentPlaceholder: "Đặt câu hỏi hoặc trả lời...",
      postComment: "Gửi",
      noCommentsYet: "Chưa có phản hồi nào.",
      shareMaterialPrefix: "Tài liệu mới được chia sẻ",
      ieltsClassToggle: "Lớp IELTS (mở khóa mục Luyện thi IELTS cho học viên)",
      ieltsClassBadge: "IELTS",
      generalClassLabel: "Tiếng Anh tổng quát",
    },
    vocab: {
      eyebrow: "Ôn tập thông minh · Phát âm chuẩn",
      title: "Từ vựng",
      subtitle:
        "Học collocation và từ vựng học thuật IELTS qua thẻ ghi nhớ, trắc nghiệm, ghép cặp và nghe chép.",
      importDeck: "Nhập bộ thẻ",
      createDeck: "Tạo bộ thẻ",
      dueForReview: "Cần ôn hôm nay",
      scheduledByFsrs: "Sẵn sàng ôn tập ngay",
      totalCards: "Tổng số thẻ",
      mastered: "Đã thuộc",
      masteredPct: "đã thuộc",
      dueShort: "cần ôn",
      cardsUnit: "thẻ",
      decksUnit: "bộ thẻ",
      masteredHint: "Từ vựng đã nhớ vững",
      reviews7d: "7 ngày qua",
      heatmapTitle: "Hoạt động học 12 tuần qua",
      totalReviewsLabel: "lượt ôn",
      currentStreak: "ngày liên tiếp",
      bestStreak: "kỷ lục",
      less: "Ít",
      more: "Nhiều",
      searchDecks: "Tìm bộ thẻ...",
      manage: "Quản lý",
      study: "Học ngay",
      backToStudio: "Quay lại mục Từ vựng",
      ukVoice: "Giọng Anh (UK)",
      usVoice: "Giọng Mỹ (US)",
      importFlashcards: "Nhập thẻ",
      quickAddCard: "Thêm thẻ nhanh",
      addCard: "Thêm thẻ",
      cardsInDeck: "Thẻ trong bộ này",
      term: "Từ vựng",
      partOfSpeech: "Từ loại",
      definition: "Định nghĩa",
      exampleSentence: "Câu ví dụ",
      editCard: "Sửa thẻ từ vựng",
      saveChanges: "Lưu thay đổi",
      modeFlashcards: "Thẻ ghi nhớ",
      modeFlashcardsDesc: "Tự động nhắc ôn từ vựng đúng lúc trước khi bạn quên.",
      modeLearn: "Luyện tập",
      modeLearnDesc: "Trắc nghiệm và gõ từ tự động lên lịch ôn tập cho bạn.",
      modeLearnMeta: "Trắc nghiệm & Gõ từ",
      modeMatch: "Ghép cặp",
      modeMatchDesc: "Thử thách tốc độ nối đúng từ vựng với nghĩa.",
      modeDictation: "Nghe chép",
      modeDictationDesc: "Nghe phát âm Anh/Mỹ và gõ lại chính xác chính tả.",
      modeDictationMeta: "Luyện nghe chép",
      bestLabel: "Kỷ lục",
      noRecordYet: "Chưa có kỷ lục",
      stateNew: "Mới",
      stateLearning: "Đang học",
      stateReview: "Ôn tập",
      stateRelearning: "Học lại",
      newToday: "Từ mới hôm nay",
      cardsRemaining: "còn lại",
      reviewed: "đã ôn",
      showAnswer: "Xem đáp án (Space)",
      clickToFlip: "Nhấp vào thẻ hoặc bấm Space để xem nghĩa",
      clickToFlipReverse: "Nhấp vào thẻ hoặc bấm Space để xem từ vựng & phát âm",
      listen: "Nghe",
      dictationPrompt: "Nhấn để nghe, sau đó gõ lại chính xác chính tả.",
      showHint: "Xem gợi ý định nghĩa",
      hideHint: "Ẩn gợi ý",
      typeWhatYouHeard: "Gõ lại từ bạn nghe được...",
      exactMatch: "Chính xác!",
      spellingLabel: "Chính tả đúng",
      checkBtn: "Kiểm tra",
      nextBtn: "Tiếp theo →",
      newRound: "Lượt mới",
      beatYourTime: "Phá kỷ lục",
      runAgain: "Chơi lại",
      practiceAgain: "Ôn lại",
      typedRecall: "Gõ từ vựng",
      multipleChoice: "Trắc nghiệm",
      termLabel: "Từ vựng",
      definitionLabel: "Định nghĩa",
      correctLabel: "đúng",
      correctBang: "Chính xác!",
      correctTermIs: "Đáp án đúng",
      nextReviewLabel: "Ôn lại sau",
      retryLater: "Sẽ xuất hiện lại sớm",
      extraNewCardsLabel: "Học thêm từ mới",
      typeMatchingTerm: "Gõ từ tiếng Anh tương ứng...",
      learnComplete: "Hoàn thành lượt luyện!",
      dictationComplete: "Hoàn thành bài nghe chép!",
      matchedIn: "Hoàn thành trong",
      bestAccuracy: "Độ chính xác cao nhất",
      termToDef: "Từ → Nghĩa",
      defToTerm: "Nghĩa → Từ",
      shortcutHint: "Space: lật · A: nghe · 1–4: đánh giá",
      daysShort: " ngày",
      reviewUnit: "lượt ôn",
      undoLast: "Hoàn tác",
      noCardsTitle: "Bộ thẻ này chưa có từ nào",
      addOrImportLink: "Thêm hoặc nhập thẻ từ vựng →",
      again: "Học lại",
      hard: "Khó",
      good: "Tốt",
      easy: "Dễ",
      sessionComplete: "Hoàn thành phiên học!",
      sessionCompleteDesc: "Làm tốt lắm! Hãy quay lại khi có thẻ mới đến hạn ôn.",
      dailyGoalComplete: "Đã đạt mục tiêu hôm nay!",
      practiceAllAgain: "Ôn lại toàn bộ",
      playMatchGame: "Chơi ghép cặp →",
      importModalTitle: "Nhập thẻ từ vựng",
      importModalTitleDeck: "Nhập bộ thẻ từ vựng",
      importModalSubtitle: "Làm theo 3 bước bên trái rồi dán danh sách thẻ vào ô bên phải.",
      step1Title: "Đảm bảo bộ thẻ bạn muốn nhập nằm trong thư viện của bạn.",
      step1Desc: "Nếu chưa có, hãy bấm \"Lưu và chỉnh sửa\" để đưa về thư viện.",
      step2Title: "Bấm biểu tượng ba chấm trên bộ thẻ, sau đó chọn \"Export\" (Xuất).",
      step2Desc: "Một cửa sổ sẽ hiện ra với các dấu phân cách giống bên phải.",
      step3Title: "Sao chép văn bản đã xuất và dán vào ô bên phải.",
      step3Desc: "Bấm Nhập để thêm thẻ mới vào VibeLMS.",
      copyPaste: "Sao chép / Dán",
      trySample: "Dùng mẫu thử",
      file: "Tải tệp",
      newDeckTitle: "Tên bộ thẻ mới",
      betweenTermDef: "Giữa từ và định nghĩa",
      betweenCards: "Giữa các thẻ",
      tab: "Tab",
      comma: "Dấu phẩy",
      newLine: "Xuống dòng",
      semicolon: "Chấm phẩy",
      nothingPasted: "Chưa dán nội dung",
      cardsReady: "thẻ sẵn sàng",
      livePreview: "Xem trước",
      importing: "Đang nhập...",
      createDeckModalTitle: "Tạo bộ thẻ từ vựng",
      createDeckModalSub: "Thêm thẻ thủ công hoặc nhập trực tiếp từ Quizlet TSV, CSV hoặc JSON.",
      deckTitle: "Tên bộ thẻ",
      topicTag: "Chủ đề",
      level: "Trình độ",
      description: "Mô tả",
      visibility: "Hiển thị",
      classroom: "Lớp học",
      shareWithClassroom: "Chia sẻ với lớp học",
      privateDeck: "Riêng tư",
      noDecksFound: "Không tìm thấy bộ thẻ nào",
      noDecksDesc:
        "Hãy tạo bộ thẻ đầu tiên hoặc lưu từ mới trực tiếp khi luyện đọc ở Chế độ Luyện tập IELTS.",
      studentProgressTab: "Tiến độ học viên",
      studentProgressSub: "Theo dõi số thẻ đã thuộc, thẻ cần ôn, lượt ôn 7 ngày qua và kỷ lục trò chơi.",
      noStudentActivity: "Chưa có học viên nào học bộ thẻ này.",
      colStudent: "Học viên",
      colMastered: "Đã thuộc",
      colDue: "Cần ôn",
      colLast7d: "7 ngày qua",
      colLastStudied: "Học gần nhất",
      colMatchBest: "Kỷ lục Ghép",
      colDictationBest: "Kỷ lục Nghe",
      neverStudied: "Chưa bắt đầu",
      mostMissedWords: "Từ hay trả lời sai",
      mostMissedWordsSub: "Những từ học viên hay nhầm nhất trong bộ thẻ này.",
      noMissedWords: "Chưa ghi nhận từ nào bị trả lời sai.",
      colMissed: "Số lần sai",
      colMissRate: "Tỉ lệ sai",
      vocabOverviewTitle: "Tiến độ Từ vựng",
      vocabOverviewSub: "Tính trên các bộ thẻ của lớp và bộ thẻ mẫu dùng chung.",
      activeLearners7d: "Học viên tích cực (7 ngày)",
      avgMastered: "TB từ đã thuộc / HV",
      colStreak: "Chuỗi ngày",
      reviewAllDue: "Ôn tất cả từ đến hạn",
      hardestWords: "Từ khó nhất",
      modeCloze: "Điền vào chỗ trống",
      modeClozeDesc: "Điền từ vựng còn thiếu vào câu ví dụ thực tế.",
      clozeQuizSheet: "Phiếu bài tập",
      answerKey: "Đáp án",
      showAnswerKey: "Hiện đáp án",
      hideAnswerKey: "Ẩn đáp án",
      searchCards: "Tìm thẻ...",
      filterAll: "Tất cả",
      filterNew: "Mới",
      filterLearning: "Đang học",
      filterMastered: "Đã thuộc",
      clozeComplete: "Hoàn thành bài điền từ!",
      fillBlankPrompt: "Gõ từ còn thiếu trong câu ví dụ.",
      noClozeSentences: "Hãy thêm câu ví dụ cho thẻ để luyện điền từ.",
      publicTemplate: "Tất cả học viên",
      deckSettings: "Cài đặt bộ thẻ",
      deckSettingsSub: "Cập nhật thông tin, quyền chia sẻ và nhịp học mỗi ngày.",
      dailyNewCards: "Số thẻ mới mỗi ngày",
      deleteDeck: "Xóa bộ thẻ",
      deleteDeckConfirmTitle: "Xóa bộ thẻ này?",
      deleteDeckConfirmBody: "Thao tác này sẽ xóa vĩnh viễn bộ thẻ và toàn bộ thẻ bên trong.",
      confirmDeleteDeck: "Xóa vĩnh viễn",
      deckSaved: "Đã lưu cài đặt bộ thẻ.",
      defaultDeckDesc: "Bộ thẻ từ vựng chọn lọc.",
      selectClassroomError: "Vui lòng chọn lớp học để chia sẻ bộ thẻ.",
      deckSettingsSaveError: "Không thể lưu cài đặt bộ thẻ.",
      deckDeleteError: "Không thể xóa bộ thẻ.",
    },
    ielts: {
      eyebrow: "Phòng luyện thi IELTS trên máy tính",
      title: "Luyện thi IELTS",
      subtitle:
        "Đề thi Học thuật & Tổng quát đầy đủ 4 kỹ năng với thang điểm IELTS chuẩn, chế độ Thi và Luyện tập linh hoạt.",
      createMockTest: "Tạo đề thi thử",
      openTestLobby: "Vào phòng chờ thi",
      attemptHistory: "Lịch sử làm bài",
      editTestAudio: "Sửa đề & Âm thanh",
      minsUnit: "phút",
      skillsUnit: "kỹ năng",
      totalAttemptsUnit: "lượt làm",
      academicModule: "Học thuật",
      generalModule: "Tổng quát",
      itemsUnit: "câu",
      examModeShort: "Chế độ Thi",
      practiceModeShort: "Chế độ Luyện tập",
      playsOnce: "Chỉ phát 1 lần",
      skillListening: "Nghe",
      skillReading: "Đọc",
      skillWriting: "Viết",
      skillSpeaking: "Nói",
      preTestCheck: "Kiểm tra thiết bị & Quy chế",
      selectMode: "1. Chọn chế độ làm bài",
      examMode: "Chế độ Thi",
      examModeDesc:
        "Tự động nộp khi hết giờ, bài Nghe chỉ phát 1 lần giống như kỳ thi thật.",
      practiceMode: "Chế độ Luyện tập",
      practiceModeDesc:
        "Không giới hạn thời gian, tua/tạm dừng âm thanh thoải mái và chuyển phần tự do.",
      soundMicCheck: "2. Kiểm tra Loa & Micro",
      playChime: "Phát thử âm",
      testMic: "Thử Micro",
      speakerPrompt: "Kiểm tra tai nghe hoặc loa",
      speakerReady: "Loa hoạt động tốt",
      micPrompt: "Kiểm tra micro Speaking",
      micReady: "Micro đang hoạt động",
      micDenied: "Không mở được micro (vẫn có thể tải tệp ghi âm)",
      beginExam: "Bắt đầu thi bấm giờ →",
      beginPractice: "Bắt đầu luyện tập →",
      submit: "Nộp bài",
      notes: "Ghi chú",
      flag: "Đánh dấu",
      flagged: "Đã đánh dấu",
      answered: "đã trả lời",
      keepWorking: "Làm tiếp",
      submitFinal: "Xác nhận nộp bài",
      reviewSubmitTitle: "Kiểm tra & Nộp bài IELTS",
      reviewSubmitSub: "Xem lại số câu đã hoàn thành ở tất cả các kỹ năng trước khi nộp.",
      keyboardShortcuts: "Phím tắt",
      shortcutsSub: "Di chuyển nhanh khi làm Đọc & Nghe mà không cần dùng chuột.",
      filterAll: "Tất cả",
      filterWrong: "Chỉ câu sai",
      filterFlagged: "Đã đánh dấu",
      showTranscript: "Hiện lời thoại",
      hideTranscript: "Ẩn lời thoại",
      writingChecklist: "Tự kiểm tra trước khi nộp",
      checkAnsweredParts: "Đã trả lời đủ các ý của đề bài",
      checkParagraphs: "Chia đoạn văn rõ ràng",
      checkSpelling: "Đã soát lại ngữ pháp và chính tả",
      targetWords: "từ mục tiêu",
      ieltsLockedTitle: "Luyện thi IELTS dành cho lớp IELTS",
      ieltsLockedBody: "Hãy tham gia một lớp IELTS bằng mã mời hoặc QR từ giáo viên để mở khóa đề thi thử. Trong lúc đó, bạn có thể làm bài tập và bài kiểm tra được giao.",
      joinIeltsClass: "Vào lớp học",
      goToExercises: "Xem Bài tập",
    },
    materials: {
      eyebrow: "Thư viện dùng chung",
      title: "Tài liệu",
      subtitle: "Tài liệu, hình ảnh, tệp nghe và video bài giảng dùng chung cho các lớp học.",
      uploadBtn: "Tải lên tài liệu",
      uploadModalTitle: "Tải lên tài liệu học tập",
      uploadModalSub: "Chia sẻ tệp cho toàn bộ học viên hoặc riêng một lớp học.",
      supportedHint: "Tài liệu, hình ảnh, âm thanh hoặc video",
      dropPrompt: "Kéo thả tệp vào đây hoặc bấm để chọn",
      changeFile: "Chọn tệp khác",
      fileTooLarge: "Tệp này quá lớn (giới hạn: {max} MB).",
      unsupportedType: "Định dạng tệp không được hỗ trợ.",
      titleLabel: "Tiêu đề",
      descriptionLabel: "Mô tả (không bắt buộc)",
      topicLabel: "Chủ đề",
      visibilityLabel: "Phạm vi hiển thị",
      allStudents: "Tất cả lớp học",
      specificClassroom: "Một lớp cụ thể",
      classroomLabel: "Lớp học",
      uploading: "Đang tải lên...",
      uploadSuccess: "Đã tải lên tài liệu!",
      searchPlaceholder: "Tìm tài liệu...",
      allTypes: "Tất cả",
      typeDocument: "Tài liệu",
      typeImage: "Hình ảnh",
      typeAudio: "Âm thanh",
      typeVideo: "Video",
      allClassrooms: "Tất cả lớp",
      preview: "Xem trước",
      download: "Tải về",
      deleteConfirmTitle: "Xóa tài liệu?",
      deleteConfirmBody: "Hành động này sẽ xóa vĩnh viễn tệp khỏi hệ thống.",
      emptyTitle: "Chưa có tài liệu nào",
      emptyDescTeacher: "Tải lên slide, phiếu bài tập, ảnh, tệp nghe hoặc video ngắn cho học viên.",
      emptyDescStudent: "Giáo viên chưa chia sẻ tài liệu nào cho lớp của bạn.",
      sharedWithAll: "Tất cả lớp",
      uploadedBy: "Đăng bởi",
      openInNewTab: "Mở tệp",
      previewUnavailable: "Không thể xem trước định dạng này. Hãy tải về để mở.",
      editMaterial: "Sửa tài liệu",
      saveMaterial: "Lưu thay đổi",
      materialUpdated: "Đã cập nhật tài liệu!",
      shareToClass: "Đăng lên lớp",
      sharedToClass: "Đã đăng vào bảng tin lớp học!",
    },
    profile: {
      eyebrow: "Hồ sơ",
      myProfile: "Hồ sơ của tôi",
      studentProfile: "Hồ sơ học viên",
      teacherProfile: "Hồ sơ giáo viên",
      adminProfile: "Hồ sơ quản trị viên",
      uploadPhoto: "Tải ảnh lên",
      changePhoto: "Đổi ảnh",
      removePhoto: "Xóa ảnh",
      avatarTooLarge: "Ảnh này quá lớn (giới hạn: 2 MB).",
      avatarInvalidType: "Vui lòng chọn một tệp ảnh hợp lệ.",
      avatarUpdated: "Đã cập nhật ảnh đại diện!",
      avatarRemoved: "Đã xóa ảnh đại diện.",
      bioLabel: "Giới thiệu bản thân",
      bioPlaceholder: "Viết vài dòng giới thiệu, band mục tiêu hoặc kế hoạch học tập...",
      bioPlaceholderStaff: "Viết vài dòng giới thiệu về kinh nghiệm giảng dạy hoặc lịch hỗ trợ...",
      noBioYet: "Chưa có lời giới thiệu.",
      saveBio: "Lưu giới thiệu",
      bioSaved: "Đã lưu giới thiệu!",
      joinedOn: "Tham gia",
      enrolledIn: "Lớp học",
      overallProgress: "Tiến độ tổng quan",
      bestOverallBand: "Band cao nhất",
      mockExams: "Bài thi thử đã chấm",
      vocabMastered: "Từ đã thuộc",
      gradedExercises: "Bài tập đã chấm",
      bandTrajectory: "Biểu đồ tiến bộ Band",
      skillBalance: "Điểm trung bình kỹ năng",
      vocabActivity: "Hoạt động học từ vựng",
      recentExams: "Lịch sử thi thử",
      noExamsYet: "Chưa có bài thi thử nào.",
      recentExercises: "Bài tập đã chấm",
      noExercisesYet: "Chưa có bài tập đã chấm nào.",
      accessDeniedTitle: "Hồ sơ riêng tư",
      accessDeniedBody: "Hồ sơ này chỉ hiển thị với chủ tài khoản và giáo viên phụ trách lớp.",
      backToDashboard: "Về trang chủ",
      teachingOverview: "Tổng quan giảng dạy",
      platformOverview: "Tổng quan hệ thống",
      classroomsTaught: "Lớp đang phụ trách",
      totalStudents: "Học viên",
      pendingGrading: "Bài chờ chấm",
      exercisesCreated: "Bài tập đã tạo",
      testsCreated: "Đề IELTS đã tạo",
      materialsShared: "Tài liệu đã tải",
      vocabDecks: "Bộ từ vựng",
      totalUsers: "Tổng người dùng",
      activeClassrooms: "Lớp đang hoạt động",
      noClassroomsYet: "Chưa phụ trách lớp học nào.",
      noChartData: "Hoàn thành một bài thi thử IELTS để xem biểu đồ tiến độ.",
      testLabel: "Đề",
      targetBandLabel: "Mục tiêu Band",
      targetBandPlaceholder: "Chọn mục tiêu",
      saveGoal: "Lưu mục tiêu",
      goalSaved: "Đã cập nhật mục tiêu band!",
      goalGap: "còn thiếu",
      goalReached: "Đã đạt mục tiêu!",
    },
    exercises: {
      eyebrow: "Thư viện bài tập",
      title: "Bài tập",
      subtitle: "Tạo bài luyện tập, bài viết và phiếu bài tập dùng lại cho các lớp học.",
      newExercise: "Tạo bài tập",
      emptyTitle: "Chưa có bài tập nào",
      emptyDesc: "Tạo bài tập đầu tiên hoặc nhập câu hỏi hàng loạt.",
      createExercise: "Tạo bài tập",
      searchPlaceholder: "Tìm bài tập...",
      duplicate: "Nhân bản",
      duplicating: "Đang sao chép...",
      assign: "Giao bài",
      assignModalTitle: "Giao cho lớp học",
      assignSuccess: "Đã giao bài tập!",
      questionsUnit: "câu",
      assignedUnit: "lớp đã giao",
      worksheet: "Phiếu bài",
      kindAssignment: "Bài tập",
      kindExam: "Bài kiểm tra",
      kindLabel: "Loại",
      studentTitle: "Bài tập & Kiểm tra",
      studentSubtitle: "Tất cả bài tập, bài luyện và đề kiểm tra không thuộc IELTS từ các lớp học của bạn.",
      studentEmptyTitle: "Chưa có bài tập hay bài kiểm tra nào",
      studentEmptyDesc: "Khi giáo viên giao bài trong lớp, danh sách sẽ xuất hiện tại đây.",
      openAction: "Bắt đầu",
      viewFeedback: "Xem nhận xét",
      continueWork: "Làm tiếp",
    },
    grading: {
      eyebrow: "Không gian chấm bài",
      title: "Hàng chờ chấm",
      subtitle: "Lọc, tìm kiếm và chấm bài viết, bản ghi Speaking và bài thi thử IELTS.",
      pending: "Chờ chấm",
      inReview: "Đang xem",
      graded: "Đã chấm",
      searchPlaceholder: "Tìm học viên hoặc bài tập...",
      emptyQueue: "Không có bài nào khớp với bộ lọc.",
      snippetBank: "Nhận xét mẫu",
      saveSnippet: "Lưu mẫu",
      snippetTitlePlaceholder: "Tên ngắn (vd: Lỗi mạo từ)",
      noSnippetsYet: "Lưu nhận xét hay dùng tại đây để chèn nhanh chỉ với 1 lần bấm.",
      comparePrevDraft: "So sánh bản trước",
      hideDiff: "Ẩn so sánh",
      prevAttemptLabel: "Lần nộp trước",
      voiceReply: "Phản hồi bằng giọng nói",
      recordReply: "Ghi âm nhận xét",
      stopReply: "Dừng ghi âm",
      replyAttached: "Đã đính kèm giọng nói",
    },
    progress: {
      eyebrow: "Phân tích cá nhân",
      title: "Tiến độ học tập",
      subtitle: "Theo dõi biểu đồ điểm IELTS, cân bằng 4 kỹ năng và bài tập đã chấm.",
      bestOverallBand: "Band cao nhất",
      completedMockExams: "Đề thi thử đã chấm",
      gradedExercises: "Bài tập đã chấm",
      bandTrajectory: "Biểu đồ tiến bộ Band",
      skillRadar: "Biểu đồ kỹ năng trung bình",
      mockExamHistory: "Lịch sử thi thử",
    },
  },
};

export const DEFAULT_ENGLISH_NAV_LABELS: Record<string, keyof Messages["nav"]> = {
  Dashboard: "dashboard",
  Classrooms: "classrooms",
  Exercises: "exercises",
  "Grading Queue": "grading",
  "IELTS Practice": "ielts",
  Vocabulary: "vocab",
  Materials: "materials",
  "My Progress": "progress",
  "Admin Console": "admin",
};

/**
 * Translates sidebar nav labels when still at their default English text,
 * while respecting custom names explicitly set by the Admin Console.
 */
export function resolveNavLabel(configuredLabel: string, fallbackKey: keyof Messages["nav"], locale: Locale): string {
  if (locale === "en") return configuredLabel;
  const matchedKey = DEFAULT_ENGLISH_NAV_LABELS[configuredLabel];
  if (matchedKey) {
    return MESSAGES.vi.nav[matchedKey];
  }
  return configuredLabel || MESSAGES.vi.nav[fallbackKey];
}

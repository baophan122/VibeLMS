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
    off: string;
    errorTitle: string;
    errorDesc: string;
    tryAgain: string;
    goDashboard: string;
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
    emailLoginHint: string;
    requiredNote: string;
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
    noClassroomsTitle: string;
    noClassroomsTeacherDesc: string;
    noClassroomsStudentDesc: string;
    defaultDesc: string;
    createModalTitle: string;
    createModalSub: string;
    titlePlaceholder: string;
    levelLabel: string;
    descriptionLabel: string;
    descriptionPlaceholder: string;
    themeAccent: string;
    selectColor: string;
    joinModalTitle: string;
    joinModalSub: string;
    joinCodeLabel: string;
    scanQrCode: string;
    hideQrScanner: string;
    createError: string;
    joinError: string;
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
    instructorLabel: string;
    copyJoinCodeTitle: string;
    postAnnouncement: string;
    announcementTitlePh: string;
    announcementBodyPh: string;
    postToStream: string;
    postedBy: string;
    deleteReplyLabel: string;
    exercisesLabel: string;
    assignBtn: string;
    noExercisesAssigned: string;
    duePrefix: string;
    submittedUnit: string;
    startArrow: string;
    ieltsMockTests: string;
    noMockTestsAssigned: string;
    academicShort: string;
    generalShort: string;
    attemptsUnit: string;
    openLobbyArrow: string;
    assignExerciseTitle: string;
    assignExerciseSub: string;
    exerciseLabel: string;
    customTitleOptional: string;
    customTitlePh: string;
    dueDateOptional: string;
    assignToClass: string;
    assignMockTestTitle: string;
    ieltsTestLabel: string;
    strictSectionLock: string;
    strictSectionLockDesc: string;
    assignMockTestBtn: string;
    studentsNav: string;
    enrollByEmail: string;
    addStudent: string;
    colEmail: string;
    colJoined: string;
    colSubmissions: string;
    colLatestBand: string;
    colAction: string;
    settingsUpdated: string;
    titleField: string;
    targetLevelField: string;
    descriptionField: string;
    joinCodeHeading: string;
    regenerateCode: string;
    allowJoinWithCode: string;
    saveSettings: string;
    qrModalTitle: string;
    qrModalSub: string;
    qrDisabledNote: string;
    copyLink: string;
    copiedLink: string;
    downloadQrPng: string;
    qrScanBanner: string;
    qrOrEnterCode: string;
    qrCameraDenied: string;
    qrNoCodeFound: string;
    qrImageReadError: string;
    qrPointCamera: string;
    qrStopCamera: string;
    qrStartCamera: string;
    qrUploadImage: string;
    joinNotFoundTitle: string;
    joinNotFoundBody: string;
    goToClassrooms: string;
    alreadyEnrolled: string;
    openClassroom: string;
    joinDisabledAlert: string;
    joinClassroomBtn: string;
    unableJoinError: string;
    unableEnrollError: string;
    bulkEnrollError: string;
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
    sfxOn: string;
    sfxOff: string;
    maskedExampleNote: string;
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
    reviewSaveFailed: string;
    undoFailed: string;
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
    emptyTestsTitle: string;
    emptyTestsDesc: string;
    builderEyebrow: string;
    editTestTitle: string;
    createTestTitle: string;
    builderSubtitle: string;
    saveChangesBtn: string;
    publishMockTestBtn: string;
    testTitleLabel: string;
    testTitlePh: string;
    moduleLabel: string;
    descriptionLabel: string;
    durationMinLabel: string;
    uploadAudioLabel: string;
    addGroupPassage: string;
    transcriptLabel: string;
    transcriptPh: string;
    attachChartMap: string;
    passagePromptLabel: string;
    questionPromptPh: string;
    answersPipePh: string;
    removeQuestionLabel: string;
    addQuestionLabel: string;
    savingStatus: string;
    saveStatusBtn: string;
    offlineBackupStatus: string;
    savedStatus: string;
    playingAudio: string;
    playedAudio: string;
    playExamAudio: string;
    passageTab: string;
    promptChartTab: string;
    questionsTab: string;
    yourEssayTab: string;
    spellcheckLabel: string;
    typeAnswerPh: string;
    essayDraftPh: string;
    shortcutNextQ: string;
    shortcutPrevQ: string;
    shortcutFlagQ: string;
    shortcutHighlight: string;
    answeredOf: string;
    flaggedUnit: string;
    leftUnit: string;
    completeBadge: string;
    savedToHighlights: string;
    alreadyInHighlights: string;
    submitFailed: string;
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
    skillFilterLabel: string;
    skillGrammar: string;
    skillVocabulary: string;
    skillMixed: string;
    studentTitle: string;
    studentSubtitle: string;
    studentEmptyTitle: string;
    studentEmptyDesc: string;
    openAction: string;
    viewFeedback: string;
    continueWork: string;
    builderEyebrow: string;
    editExerciseTitle: string;
    createExerciseTitle: string;
    builderSubtitle: string;
    importQuestions: string;
    saveExercise: string;
    exerciseTitleLabel: string;
    exerciseTitlePh: string;
    skillFocus: string;
    levelLabel: string;
    studentInstructions: string;
    includeWorksheet: string;
    worksheetAttached: string;
    replaceWorksheet: string;
    uploadWorksheet: string;
    groupHeading: string;
    untitledSection: string;
    attachMedia: string;
    sectionTitle: string;
    sectionInstructions: string;
    passageOptional: string;
    passagePh: string;
    questionLabel: string;
    promptLabel: string;
    promptPh: string;
    optionPrefix: string;
    acceptedAnswersLabel: string;
    acceptedAnswersPh: string;
    maxWordsOptional: string;
    pointsLabel: string;
    addQuestion: string;
    addGroup: string;
    importModalTitle: string;
    importModalSub: string;
    importPayload: string;
    importAutoCheck: string;
    validateAppend: string;
    enterTitleError: string;
    assignmentEyebrow: string;
    answerCarefully: string;
    attachedWorksheetLabel: string;
    openWorksheet: string;
    attachCompletedFile: string;
    draftSaved: string;
    saveDraft: string;
    submitAssignment: string;
    maxWordsHint: string;
    essayPlaceholder: string;
    wordsUnit: string;
    uploadResponseFile: string;
    typeAnswerPh: string;
    opensAtPrefix: string;
    deadlinePassed: string;
    timeLimitExpired: string;
    timeRemainingLabel: string;
    lateAllowedHint: string;
    noLateHint: string;
    notOpenYet: string;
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
    oldestFirst: string;
    newestFirst: string;
    submittedPrefix: string;
    unsavedChanges: string;
    saveDraft: string;
    requestRevision: string;
    publishGrade: string;
    publishReport: string;
    publishAndNext: string;
    previewTrf: string;
    objectiveScoreLabel: string;
    overrideLabel: string;
    autoLabel: string;
    overrideCorrectTitle: string;
    overrideIncorrectTitle: string;
    studentLabel: string;
    noAnswer: string;
    acceptedKeyLabel: string;
    overrideNotePh: string;
    rubricWritingTitle: string;
    overallFeedbackLabel: string;
    overallFeedbackPh: string;
    revisionNoteLabel: string;
    revisionNotePh: string;
    attachAnnotatedFile: string;
    revisionHistory: string;
    backToQueue: string;
    gradePublishedMsg: string;
    revisionRequestedMsg: string;
    draftSavedMsg: string;
    overrideHintPrefix: string;
    overrideCountUnit: string;
    keyLabel: string;
    listeningTab: string;
    readingTab: string;
    writingTab: string;
    speakingTab: string;
    historyTab: string;
    underLengthPenalty: string;
    noAudioUploaded: string;
    noRevisionsYet: string;
    examinerSummaryLabel: string;
    examinerSummaryPh: string;
    provisionalLabel: string;
    overallBandLabel: string;
    writingWeightLabel: string;
    task1RubricWeight: string;
    task2RubricWeight: string;
    speakingRubricTitle: string;
    selectToAnnotate: string;
    inlineFeedbackNotes: string;
    noWrittenResponse: string;
    annotatingPrefix: string;
    infoPraise: string;
    minorIssue: string;
    majorError: string;
    quickCommentBank: string;
    writeFeedbackPh: string;
    suggestedRewritePh: string;
    addAnnotation: string;
    suggestionPrefix: string;
    majorBadge: string;
    speedLabel: string;
    pinCommentPh: string;
    pinTime: string;
    audioNotesUnit: string;
    savingLabel: string;
    pronunciationOpt: string;
    fluencyOpt: string;
    lexicalOpt: string;
    grammarOpt: string;
    praiseOpt: string;
    draftLabel: string;
    blankLabel: string;
    savedSnippets: string;
    deleteSnippet: string;
    editAnnotation: string;
    removeAnnotation: string;
    overlappingNotes: string;
    voiceFeedbackDefault: string;
    acceptedByTeacher: string;
    markedIncorrectByTeacher: string;
    acceptedByExaminer: string;
    markedIncorrectByExaminer: string;
    studentRecording: string;
    uploadFailed: string;
    saveGradeFailed: string;
    task1ChartAlt: string;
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
  admin: {
    eyebrow: string;
    subtitle: string;
    tabOverview: string;
    tabStyling: string;
    tabSections: string;
    tabControls: string;
    tabUsers: string;
    tabClassrooms: string;
    tabAudit: string;
    totalUsers: string;
    classrooms: string;
    ieltsTests: string;
    vocabDecks: string;
    localUploads: string;
    storedFilesUnit: string;
    activeConfigTitle: string;
    activeConfigSub: string;
    backupDb: string;
    customizeUi: string;
    managePolicies: string;
    selfRegLabel: string;
    enabled: string;
    disabled: string;
    visible: string;
    hidden: string;
    defaultVoiceLabel: string;
    usEnglish: string;
    ukEnglish: string;
    maxUploadLabel: string;
    bandTableTitle: string;
    brandIdentityTitle: string;
    brandName: string;
    brandTagline: string;
    customLogoLabel: string;
    customFaviconLabel: string;
    uploading: string;
    replaceLogo: string;
    uploadLogo: string;
    replaceIcon: string;
    uploadIcon: string;
    announcementBanner: string;
    announcementPlaceholder: string;
    toneLabel: string;
    toneInfo: string;
    toneWarning: string;
    toneSuccess: string;
    colorPaletteTitle: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    borderRadius: string;
    radiusSharp: string;
    radiusRounded: string;
    radiusPill: string;
    fontScale: string;
    scaleCompact: string;
    scaleDefault: string;
    scaleComfortable: string;
    colorMode: string;
    modeLight: string;
    modeDark: string;
    modeSystem: string;
    resetAllDefaults: string;
    saveStylingLive: string;
    liveThemePreview: string;
    sampleCardTitle: string;
    sampleCardDesc: string;
    secondaryBadge: string;
    accentBadge: string;
    primaryBtn: string;
    sectionNamesTitle: string;
    sectionNamesSub: string;
    restoreDefaultLabels: string;
    saveSectionNames: string;
    sidebarPreview: string;
    accessTogglesTitle: string;
    allowSelfReg: string;
    enableJoinNewClasses: string;
    enableVocabToggle: string;
    enablePracticeToggle: string;
    enableNotesToggle: string;
    defaultsLimitsTitle: string;
    defaultNewCardsLabel: string;
    maxUploadInputLabel: string;
    maxUploadInputHint: string;
    defaultVoiceInputLabel: string;
    maintenanceNoticeLabel: string;
    maintenancePlaceholder: string;
    saveControls: string;
    colClassroom: string;
    colTeacher: string;
    colStudents: string;
    colJoinCode: string;
    colStatus: string;
    colActions: string;
    archived: string;
    active: string;
    joinOpen: string;
    joinLocked: string;
    lockJoin: string;
    openJoin: string;
    archive: string;
    unarchive: string;
    colTime: string;
    colActor: string;
    colAction: string;
    colTarget: string;
    colDetails: string;
    noAuditLogs: string;
    tempPassword: string;
    roleLabel: string;
    createAccount: string;
    colName: string;
    resetPassword: string;
    disable: string;
    enable: string;
    resetPasswordTitle: string;
    newPassword: string;
    newPasswordHint: string;
    shareTempPasswordNote: string;
    updatePassword: string;
    passwordUpdatedFor: string;
    settingsSavedSuffix: string;
    defaultsResetMsg: string;
    networkSaveError: string;
    uploadAssetFailed: string;
    createUserFailed: string;
    updateStatusFailed: string;
    updateRoleFailed: string;
    resetPasswordFailed: string;
    saveSettingsFailed: string;
    resetDefaultsFailed: string;
  };
  reports: {
    backToPrefix: string;
    submissionEyebrow: string;
    submittedPrefix: string;
    reviseResubmit: string;
    teacherSummary: string;
    downloadAnnotatedFile: string;
    correct: string;
    incorrect: string;
    yourAnswer: string;
    blank: string;
    acceptedPrefix: string;
    rubricBreakdown: string;
    gradeHistory: string;
    backToIelts: string;
    openInGradingStudio: string;
    trfTitle: string;
    candidateLabel: string;
    pendingReview: string;
    criteriaCount: string;
    pendingBanner: string;
    annotatedFile: string;
    teacherNotesSummary: string;
    skillProfile: string;
    criterionComparison: string;
    examinerSummary: string;
    noSummaryYet: string;
    writingReviewTitle: string;
    rubricPending: string;
    speakingReviewTitle: string;
    noAudioAttached: string;
    reportHistory: string;
    nameSheetLabel: string;
    dateSheetLabel: string;
    printPdf: string;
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
      all: "All",
      signIn: "Sign in",
      signOut: "Sign out",
      getStarted: "Get started",
      students: "students",
      loading: "Loading",
      off: "Off",
      errorTitle: "Something went wrong",
      errorDesc: "An unexpected error interrupted this page. Your saved progress is safe.",
      tryAgain: "Try again",
      goDashboard: "Dashboard",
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
      emailLoginHint: "This email will be used to sign in.",
      requiredNote: "Required fields",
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
      joinHint: "Ask your teacher for a classroom join code or scan a QR poster to see assigned work.",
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
      noClassroomsTitle: "No classrooms yet",
      noClassroomsTeacherDesc: "Create your first classroom to generate a join code and enroll students.",
      noClassroomsStudentDesc: "Ask your teacher for a join code to join a classroom.",
      defaultDesc: "Structured English learning classroom.",
      createModalTitle: "Create New Classroom",
      createModalSub: "A unique join code will be generated automatically.",
      titlePlaceholder: "e.g., B2 English — Spring Cohort",
      levelLabel: "Level / target",
      descriptionLabel: "Description",
      descriptionPlaceholder: "Course goals, meeting schedule, and focus skills...",
      themeAccent: "Theme accent",
      selectColor: "Select color",
      joinModalTitle: "Join Classroom by Code or QR",
      joinModalSub: "Enter a join code, scan with your camera, or upload a QR image.",
      joinCodeLabel: "Join code",
      scanQrCode: "Scan QR Code",
      hideQrScanner: "Hide QR Scanner",
      createError: "Unable to create classroom",
      joinError: "Unable to join classroom",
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
      instructorLabel: "Instructor",
      copyJoinCodeTitle: "Click to copy join code",
      postAnnouncement: "Post Announcement",
      announcementTitlePh: "Announcement title...",
      announcementBodyPh: "Share instructions, study tips, or schedule updates with the class...",
      postToStream: "Post to Stream",
      postedBy: "Posted by",
      deleteReplyLabel: "Delete reply",
      exercisesLabel: "Exercises",
      assignBtn: "Assign",
      noExercisesAssigned: "No exercises assigned yet.",
      duePrefix: "Due",
      submittedUnit: "submitted",
      startArrow: "Start →",
      ieltsMockTests: "IELTS Mock Tests",
      noMockTestsAssigned: "No mock tests assigned yet.",
      academicShort: "Academic",
      generalShort: "General",
      attemptsUnit: "attempts",
      openLobbyArrow: "Open Lobby →",
      assignExerciseTitle: "Assign Exercise",
      assignExerciseSub: "Publish an exercise from your library to this classroom.",
      exerciseLabel: "Exercise",
      customTitleOptional: "Custom assignment title (optional)",
      customTitlePh: "e.g., Week 5 Homework",
      dueDateOptional: "Due date (optional)",
      assignToClass: "Assign to Class",
      assignMockTestTitle: "Assign IELTS Mock Test",
      ieltsTestLabel: "IELTS Test",
      strictSectionLock: "Strict section lock (Exam Mode)",
      strictSectionLockDesc: "Prevent returning to earlier skills (e.g., Listening) once students move forward.",
      assignMockTestBtn: "Assign Mock Test",
      studentsNav: "Students",
      enrollByEmail: "Enroll student by email",
      addStudent: "Add Student",
      colEmail: "Email",
      colJoined: "Joined",
      colSubmissions: "Submissions",
      colLatestBand: "Latest Band",
      colAction: "Action",
      settingsUpdated: "Classroom settings updated.",
      titleField: "Title",
      targetLevelField: "Target level",
      descriptionField: "Description",
      joinCodeHeading: "Join Code",
      regenerateCode: "Regenerate Code",
      allowJoinWithCode: "Allow students to join with code",
      saveSettings: "Save Settings",
      qrModalTitle: "Classroom QR Code",
      qrModalSub: "Display on screen or print so students can join with their phone camera.",
      qrDisabledNote: "Joining by code is currently disabled in Classroom Settings.",
      copyLink: "Copy Link",
      copiedLink: "Copied Link",
      downloadQrPng: "Download Printable Image",
      qrScanBanner: "SCAN TO JOIN CLASSROOM",
      qrOrEnterCode: "Or enter join code:",
      qrCameraDenied: "Camera access denied or unavailable. Upload a QR code image instead.",
      qrNoCodeFound: "No valid QR code found in that image.",
      qrImageReadError: "Could not read that image file.",
      qrPointCamera: "Point your camera at the classroom QR code…",
      qrStopCamera: "Stop Camera",
      qrStartCamera: "Start Camera Scan",
      qrUploadImage: "Upload QR Image",
      joinNotFoundTitle: "Classroom Not Found",
      joinNotFoundBody: "No active classroom matched code",
      goToClassrooms: "Go to Classrooms",
      alreadyEnrolled: "You're already enrolled",
      openClassroom: "Open Classroom",
      joinDisabledAlert: "Joining by QR or code is currently disabled for this classroom.",
      joinClassroomBtn: "Join Classroom",
      unableJoinError: "Unable to join classroom",
      unableEnrollError: "Unable to enroll student",
      bulkEnrollError: "Bulk enrollment failed",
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
      sfxOn: "Sounds on",
      sfxOff: "Sounds off",
      maskedExampleNote: "Target word hidden in example",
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
      reviewSaveFailed: "Could not save your review. Please try again.",
      undoFailed: "Could not undo your last review. Please try again.",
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
      emptyTestsTitle: "No mock tests available yet",
      emptyTestsDesc: "Published IELTS practice tests will appear here once created.",
      builderEyebrow: "IELTS Authoring Studio",
      editTestTitle: "Edit IELTS Mock Test",
      createTestTitle: "Create IELTS Mock Test",
      builderSubtitle: "Configure Listening audio, multi-passage Reading, Writing Task 1 charts & Task 2 prompts, and Speaking parts.",
      saveChangesBtn: "Save Changes",
      publishMockTestBtn: "Publish Mock Test",
      testTitleLabel: "Test title",
      testTitlePh: "Academic IELTS Mock Test 2",
      moduleLabel: "IELTS Module",
      descriptionLabel: "Description",
      durationMinLabel: "Duration (min)",
      uploadAudioLabel: "Upload Audio",
      addGroupPassage: "Add Group / Passage",
      transcriptLabel: "Listening Transcript (optional, shown only in Practice Mode)",
      transcriptPh: "Paste the audio transcript so students can check tricky phrasing in Practice Mode...",
      attachChartMap: "Attach Chart / Map",
      passagePromptLabel: "Passage / Writing Prompt / Cue Card",
      questionPromptPh: "Question prompt",
      answersPipePh: "Answer(s) via |",
      removeQuestionLabel: "Remove question",
      addQuestionLabel: "Add Question",
      savingStatus: "Saving...",
      saveStatusBtn: "Save",
      offlineBackupStatus: "Offline backup",
      savedStatus: "Saved",
      playingAudio: "Playing...",
      playedAudio: "Played",
      playExamAudio: "Play Exam Audio",
      passageTab: "Passage",
      promptChartTab: "Prompt & Chart",
      questionsTab: "Questions",
      yourEssayTab: "Your Essay",
      spellcheckLabel: "Spellcheck",
      typeAnswerPh: "Type your answer...",
      essayDraftPh: "Start drafting your response here — saved automatically...",
      shortcutNextQ: "Jump to next question in current skill",
      shortcutPrevQ: "Jump to previous question in current skill",
      shortcutFlagQ: "Flag / unflag the focused question",
      shortcutHighlight: "Highlight currently selected passage text",
      answeredOf: "answered",
      flaggedUnit: "flagged",
      leftUnit: "left",
      completeBadge: "Complete",
      savedToHighlights: "Saved to Practice Highlights",
      alreadyInHighlights: "Already in Practice Highlights",
      submitFailed: "Could not submit your attempt. Your answers are kept on this device — please try again.",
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
      skillFilterLabel: "Skill",
      skillGrammar: "Grammar",
      skillVocabulary: "Vocabulary",
      skillMixed: "Mixed",
      studentTitle: "Assignments & Exams",
      studentSubtitle: "All non-IELTS coursework, quizzes, and exams assigned across your classrooms.",
      studentEmptyTitle: "No assignments or exams yet",
      studentEmptyDesc: "When your teacher assigns work in a classroom, it will appear here.",
      openAction: "Start",
      viewFeedback: "View Feedback",
      continueWork: "Continue",
      builderEyebrow: "Exercise Studio",
      editExerciseTitle: "Edit Exercise",
      createExerciseTitle: "Create New Exercise",
      builderSubtitle: "Build structured drills, writing tasks, audio questions, or attach worksheets.",
      importQuestions: "Import Questions",
      saveExercise: "Save Exercise",
      exerciseTitleLabel: "Exercise title",
      exerciseTitlePh: "e.g., Unit 4 Reading: Climate Adaptation",
      skillFocus: "Skill focus",
      levelLabel: "Level",
      studentInstructions: "Student instructions",
      includeWorksheet: "Include downloadable worksheet",
      worksheetAttached: "Attached",
      replaceWorksheet: "Replace Worksheet",
      uploadWorksheet: "Upload Worksheet",
      groupHeading: "Group",
      untitledSection: "Untitled Section",
      attachMedia: "Attach Media",
      sectionTitle: "Section title",
      sectionInstructions: "Section instructions",
      passageOptional: "Passage / Prompt (optional)",
      passagePh: "Paste a reading passage, audio transcript, or essay prompt...",
      questionLabel: "Question",
      promptLabel: "Prompt",
      promptPh: "Enter question text...",
      optionPrefix: "Option",
      acceptedAnswersLabel: "Accepted answer(s) — separate by |",
      acceptedAnswersPh: "e.g. A  or  analyse|analyze",
      maxWordsOptional: "Max words (optional)",
      pointsLabel: "Points",
      addQuestion: "Add Question",
      addGroup: "Add Question Group",
      importModalTitle: "Import Questions",
      importModalSub: "Paste or load a sample template to append question groups.",
      importPayload: "Question data",
      importAutoCheck: "Checked automatically before adding to your exercise.",
      validateAppend: "Add Questions",
      enterTitleError: "Please enter an exercise title.",
      assignmentEyebrow: "Assignment",
      answerCarefully: "Answer all questions carefully before submitting.",
      attachedWorksheetLabel: "Attached Worksheet",
      openWorksheet: "Open Worksheet",
      attachCompletedFile: "Attach Completed File",
      draftSaved: "Draft saved!",
      saveDraft: "Save Draft",
      submitAssignment: "Submit Assignment",
      maxWordsHint: "Max",
      essayPlaceholder: "Write your essay or extended answer here...",
      wordsUnit: "words",
      uploadResponseFile: "Upload response file",
      typeAnswerPh: "Type your answer...",
      opensAtPrefix: "Opens",
      deadlinePassed: "The deadline for this assignment has passed.",
      timeLimitExpired: "The time limit for this attempt has expired.",
      timeRemainingLabel: "Time remaining",
      lateAllowedHint: "Late submissions allowed",
      noLateHint: "No late submissions",
      notOpenYet: "This assignment is not open yet.",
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
      oldestFirst: "Oldest First",
      newestFirst: "Newest First",
      submittedPrefix: "Submitted",
      unsavedChanges: "Unsaved changes · Ctrl+S",
      saveDraft: "Save Draft",
      requestRevision: "Request Revision",
      publishGrade: "Publish Grade",
      publishReport: "Publish Report",
      publishAndNext: "Publish & Next",
      previewTrf: "Preview Report",
      objectiveScoreLabel: "Objective Score (auto-graded + teacher overrides)",
      overrideLabel: "Override",
      autoLabel: "Auto",
      overrideCorrectTitle: "Override: Mark Correct",
      overrideIncorrectTitle: "Override: Mark Incorrect",
      studentLabel: "Student",
      noAnswer: "No answer",
      acceptedKeyLabel: "Accepted key",
      overrideNotePh: "Override reason note (shown in history)...",
      rubricWritingTitle: "IELTS Writing Rubric",
      overallFeedbackLabel: "Overall teacher feedback",
      overallFeedbackPh: "Summarize key strengths and top priorities for the next draft...",
      revisionNoteLabel: "Revision log note (optional)",
      revisionNotePh: "e.g., Re-graded after clarifying conclusion paragraph",
      attachAnnotatedFile: "Attach Annotated File",
      revisionHistory: "Revision History",
      backToQueue: "← Back to Grading Queue",
      gradePublishedMsg: "Grade & annotations published to student!",
      revisionRequestedMsg: "Revision requested.",
      draftSavedMsg: "Draft saved (Ctrl+S).",
      overrideHintPrefix: "Click ✓ or ✗ to override any auto-graded item. Band updates live above.",
      overrideCountUnit: "override(s)",
      keyLabel: "Key",
      listeningTab: "Listening",
      readingTab: "Reading",
      writingTab: "Writing",
      speakingTab: "Speaking",
      historyTab: "History",
      underLengthPenalty: "Under target length",
      noAudioUploaded: "No audio recording uploaded.",
      noRevisionsYet: "No revisions saved yet. Saving a draft or publishing creates a snapshot.",
      examinerSummaryLabel: "Examiner Summary Feedback",
      examinerSummaryPh: "Give encouraging, targeted action steps for the student's next band target...",
      provisionalLabel: "Provisional",
      overallBandLabel: "Overall Band",
      writingWeightLabel: "Writing (1:2)",
      task1RubricWeight: "Writing Task 1 (1/3 weight)",
      task2RubricWeight: "Writing Task 2 (2/3 weight)",
      speakingRubricTitle: "Speaking Rubric",
      selectToAnnotate: "Select any phrase below to annotate inline. Click highlighted text to inspect overlaps.",
      inlineFeedbackNotes: "Inline Feedback Notes",
      noWrittenResponse: "No written response submitted.",
      annotatingPrefix: "Annotating",
      infoPraise: "Info / Praise",
      minorIssue: "Minor Issue",
      majorError: "Major Error",
      quickCommentBank: "Quick Comment Bank",
      writeFeedbackPh: "Write specific, actionable feedback...",
      suggestedRewritePh: "Optional suggested rewrite...",
      addAnnotation: "Add Annotation",
      suggestionPrefix: "Suggestion",
      majorBadge: "Major",
      speedLabel: "Speed",
      pinCommentPh: "Pin comment at current playback time...",
      pinTime: "Pin Time",
      audioNotesUnit: "audio notes",
      savingLabel: "Saving...",
      pronunciationOpt: "Pronunciation",
      fluencyOpt: "Fluency / Coherence",
      lexicalOpt: "Lexical",
      grammarOpt: "Grammar",
      praiseOpt: "Strength / Praise",
      draftLabel: "Draft",
      blankLabel: "Blank",
      savedSnippets: "Saved Snippets",
      deleteSnippet: "Delete snippet",
      editAnnotation: "Edit annotation",
      removeAnnotation: "Remove annotation",
      overlappingNotes: "overlapping notes — click to view all",
      voiceFeedbackDefault: "Voice feedback",
      acceptedByTeacher: "Accepted by teacher",
      markedIncorrectByTeacher: "Marked incorrect by teacher",
      acceptedByExaminer: "Accepted by examiner",
      markedIncorrectByExaminer: "Marked incorrect by examiner",
      studentRecording: "Student Recording",
      uploadFailed: "Upload failed",
      saveGradeFailed: "Failed to save grade",
      task1ChartAlt: "Task 1 reference chart",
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
    admin: {
      eyebrow: "System Administration",
      subtitle: "Customize branding, UI theme, section labels, policies, user accounts, and classrooms.",
      tabOverview: "Overview",
      tabStyling: "Styling & Branding",
      tabSections: "Section Names",
      tabControls: "LMS Controls",
      tabUsers: "Users",
      tabClassrooms: "Classrooms",
      tabAudit: "Audit Log",
      totalUsers: "Total Users",
      classrooms: "Classrooms",
      ieltsTests: "IELTS Tests",
      vocabDecks: "Vocab Decks",
      localUploads: "Local Uploads",
      storedFilesUnit: "stored files",
      activeConfigTitle: "Active Platform Configuration",
      activeConfigSub: "Current brand identity and policy switches across",
      backupDb: "Backup Data",
      customizeUi: "Customize UI",
      managePolicies: "Manage Policies",
      selfRegLabel: "Self-Registration",
      enabled: "Enabled",
      disabled: "Disabled",
      visible: "Visible",
      hidden: "Hidden",
      defaultVoiceLabel: "Default Voice",
      usEnglish: "American (US)",
      ukEnglish: "British (UK)",
      maxUploadLabel: "Max Upload Limit",
      bandTableTitle: "IELTS Band Score Conversion Table",
      brandIdentityTitle: "Brand Identity & Global Banner",
      brandName: "Brand Name",
      brandTagline: "Brand Tagline",
      customLogoLabel: "Custom Logo",
      customFaviconLabel: "Custom Favicon",
      uploading: "Uploading...",
      replaceLogo: "Replace Logo",
      uploadLogo: "Upload Logo",
      replaceIcon: "Replace Icon",
      uploadIcon: "Upload Icon",
      announcementBanner: "Global Announcement Banner",
      announcementPlaceholder: "Optional notice displayed at the top of every page...",
      toneLabel: "Tone",
      toneInfo: "Info",
      toneWarning: "Warning",
      toneSuccess: "Success",
      colorPaletteTitle: "Color Palette & Presets",
      primaryColor: "Primary Color",
      secondaryColor: "Secondary Color",
      accentColor: "Accent Color",
      borderRadius: "Border Radius",
      radiusSharp: "Sharp",
      radiusRounded: "Rounded",
      radiusPill: "Pill",
      fontScale: "Font Scale",
      scaleCompact: "Compact",
      scaleDefault: "Default",
      scaleComfortable: "Large",
      colorMode: "Color Mode",
      modeLight: "Light",
      modeDark: "Dark",
      modeSystem: "System",
      resetAllDefaults: "Reset All to Defaults",
      saveStylingLive: "Save Styling & Apply Live",
      liveThemePreview: "Live Theme Preview",
      sampleCardTitle: "Sample Assignment Card",
      sampleCardDesc: "Previewing radius, accent tags, and primary action button contrast.",
      secondaryBadge: "Secondary",
      accentBadge: "Accent",
      primaryBtn: "Primary Button",
      sectionNamesTitle: "Sidebar Section Names",
      sectionNamesSub: "Rename any navigation item across the LMS.",
      restoreDefaultLabels: "Restore Default Labels",
      saveSectionNames: "Save Section Names",
      sidebarPreview: "Sidebar Preview",
      accessTogglesTitle: "Access & Feature Toggles",
      allowSelfReg: "Allow student self-registration",
      enableJoinNewClasses: "Enable join codes on newly created classrooms",
      enableVocabToggle: "Enable Vocabulary section",
      enablePracticeToggle: "Enable IELTS Practice Mode (untimed)",
      enableNotesToggle: "Enable Exam Notes & Bookmarks drawer",
      defaultsLimitsTitle: "Defaults & Operational Limits",
      defaultNewCardsLabel: "Default New Cards / Day (new decks)",
      maxUploadInputLabel: "Max File Upload Size (MB)",
      maxUploadInputHint: "Applies to materials, speaking recordings, worksheets, and attachments.",
      defaultVoiceInputLabel: "Default Pronunciation Voice",
      maintenanceNoticeLabel: "Maintenance Notice (shown to Teachers & Students only)",
      maintenancePlaceholder: "e.g. Scheduled backup tonight — please submit essays beforehand.",
      saveControls: "Save LMS Controls",
      colClassroom: "Classroom",
      colTeacher: "Teacher",
      colStudents: "Students",
      colJoinCode: "Join Code",
      colStatus: "Status",
      colActions: "Actions",
      archived: "Archived",
      active: "Active",
      joinOpen: "Join Open",
      joinLocked: "Join Locked",
      lockJoin: "Lock Join",
      openJoin: "Open Join",
      archive: "Archive",
      unarchive: "Unarchive",
      colTime: "Time",
      colActor: "Actor",
      colAction: "Action",
      colTarget: "Target",
      colDetails: "Details",
      noAuditLogs: "No administrative actions recorded yet.",
      tempPassword: "Temp password",
      roleLabel: "Role",
      createAccount: "Create Account",
      colName: "Name",
      resetPassword: "Reset Password",
      disable: "Disable",
      enable: "Enable",
      resetPasswordTitle: "Reset User Password",
      newPassword: "New password",
      newPasswordHint: "Minimum 8 characters. Active sessions for this user will be signed out.",
      shareTempPasswordNote: "Share this temporary password securely with the user.",
      updatePassword: "Update Password",
      passwordUpdatedFor: "Password updated for",
      settingsSavedSuffix: "saved and applied live.",
      defaultsResetMsg: "All styling, section labels, and LMS policies reset to defaults.",
      networkSaveError: "Network error while saving settings.",
      uploadAssetFailed: "Failed to upload image.",
      createUserFailed: "Unable to create user",
      updateStatusFailed: "Unable to update user status",
      updateRoleFailed: "Unable to update user role",
      resetPasswordFailed: "Unable to reset password",
      saveSettingsFailed: "Failed to save settings",
      resetDefaultsFailed: "Unable to reset defaults",
    },
    reports: {
      backToPrefix: "Back to",
      submissionEyebrow: "Submission Review",
      submittedPrefix: "Submitted",
      reviseResubmit: "Revise & Resubmit",
      teacherSummary: "Teacher Feedback Summary",
      downloadAnnotatedFile: "Download Annotated File",
      correct: "Correct",
      incorrect: "Incorrect",
      yourAnswer: "Your answer",
      blank: "Blank",
      acceptedPrefix: "Accepted",
      rubricBreakdown: "IELTS Rubric Breakdown",
      gradeHistory: "Grade History",
      backToIelts: "Back to IELTS Practice",
      openInGradingStudio: "Open in Grading Studio",
      trfTitle: "Test Report Form (Practice)",
      candidateLabel: "Candidate",
      pendingReview: "Pending review",
      criteriaCount: "4 criteria",
      pendingBanner: "Listening & Reading are auto-scored. Writing & Speaking bands publish once your teacher completes grading.",
      annotatedFile: "Annotated File",
      teacherNotesSummary: "Teacher Notes Summary",
      skillProfile: "4-Skill Profile",
      criterionComparison: "Criterion Comparison",
      examinerSummary: "Examiner Summary & Next Steps",
      noSummaryYet: "Your teacher has not published summary feedback yet. Once reviewed, targeted advice and inline annotations will appear here.",
      writingReviewTitle: "Writing Review & Inline Annotations",
      rubricPending: "Rubric scores pending teacher review.",
      speakingReviewTitle: "Speaking Responses & Timestamped Notes",
      noAudioAttached: "No audio recordings attached to this attempt.",
      reportHistory: "Report History",
      nameSheetLabel: "Name",
      dateSheetLabel: "Date",
      printPdf: "Print / Save PDF",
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
      all: "Tất cả",
      signIn: "Đăng nhập",
      signOut: "Đăng xuất",
      getStarted: "Bắt đầu ngay",
      students: "học viên",
      loading: "Đang tải",
      off: "Tắt",
      errorTitle: "Đã xảy ra lỗi",
      errorDesc: "Một lỗi ngoài ý muốn đã làm gián đoạn trang này. Tiến độ đã lưu của bạn vẫn an toàn.",
      tryAgain: "Thử lại",
      goDashboard: "Trang chủ",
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
      emailLoginHint: "Email này sẽ được dùng để đăng nhập.",
      requiredNote: "Thông tin bắt buộc",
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
      joinHint: "Hãy xin mã lớp từ giáo viên hoặc quét mã QR để xem danh sách bài tập được giao.",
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
      noClassroomsTitle: "Chưa có lớp học nào",
      noClassroomsTeacherDesc: "Tạo lớp học đầu tiên để nhận mã mời và thêm học viên.",
      noClassroomsStudentDesc: "Hãy xin giáo viên mã mời hoặc mã QR để tham gia lớp học.",
      defaultDesc: "Lớp học tiếng Anh có lộ trình.",
      createModalTitle: "Tạo lớp học mới",
      createModalSub: "Mã mời riêng sẽ được tạo tự động.",
      titlePlaceholder: "vd: Tiếng Anh B2 — Khóa mùa Xuân",
      levelLabel: "Trình độ / mục tiêu",
      descriptionLabel: "Mô tả",
      descriptionPlaceholder: "Mục tiêu khóa học, lịch học và kỹ năng trọng tâm...",
      themeAccent: "Màu nhấn",
      selectColor: "Chọn màu",
      joinModalTitle: "Vào lớp bằng mã mời hoặc QR",
      joinModalSub: "Nhập mã mời, quét bằng camera hoặc tải ảnh mã QR.",
      joinCodeLabel: "Mã mời",
      scanQrCode: "Quét mã QR",
      hideQrScanner: "Ẩn máy quét QR",
      createError: "Không thể tạo lớp học",
      joinError: "Không thể tham gia lớp học",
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
      instructorLabel: "Giáo viên",
      copyJoinCodeTitle: "Bấm để sao chép mã lớp",
      postAnnouncement: "Đăng thông báo",
      announcementTitlePh: "Tiêu đề thông báo...",
      announcementBodyPh: "Chia sẻ hướng dẫn, mẹo học tập hoặc lịch học với cả lớp...",
      postToStream: "Đăng lên bảng tin",
      postedBy: "Đăng bởi",
      deleteReplyLabel: "Xóa phản hồi",
      exercisesLabel: "Bài tập",
      assignBtn: "Giao bài",
      noExercisesAssigned: "Chưa có bài tập nào được giao.",
      duePrefix: "Hạn",
      submittedUnit: "đã nộp",
      startArrow: "Bắt đầu →",
      ieltsMockTests: "Đề thi thử IELTS",
      noMockTestsAssigned: "Chưa có đề thi thử nào được giao.",
      academicShort: "Học thuật",
      generalShort: "Tổng quát",
      attemptsUnit: "lượt làm",
      openLobbyArrow: "Vào phòng chờ →",
      assignExerciseTitle: "Giao bài tập",
      assignExerciseSub: "Phát hành một bài tập từ thư viện cho lớp học này.",
      exerciseLabel: "Bài tập",
      customTitleOptional: "Tiêu đề tùy chỉnh (không bắt buộc)",
      customTitlePh: "vd: Bài tập tuần 5",
      dueDateOptional: "Hạn nộp (không bắt buộc)",
      assignToClass: "Giao cho lớp",
      assignMockTestTitle: "Giao đề thi thử IELTS",
      ieltsTestLabel: "Đề thi IELTS",
      strictSectionLock: "Khóa chuyển phần (Chế độ Thi)",
      strictSectionLockDesc: "Ngăn quay lại các kỹ năng trước (vd: Nghe) khi học viên đã chuyển sang phần tiếp theo.",
      assignMockTestBtn: "Giao đề thi thử",
      studentsNav: "Học viên",
      enrollByEmail: "Thêm học viên bằng email",
      addStudent: "Thêm học viên",
      colEmail: "Email",
      colJoined: "Ngày vào",
      colSubmissions: "Bài đã nộp",
      colLatestBand: "Band gần nhất",
      colAction: "Thao tác",
      settingsUpdated: "Đã cập nhật cài đặt lớp học.",
      titleField: "Tên lớp",
      targetLevelField: "Trình độ mục tiêu",
      descriptionField: "Mô tả",
      joinCodeHeading: "Mã tham gia",
      regenerateCode: "Tạo mã mới",
      allowJoinWithCode: "Cho phép học viên vào lớp bằng mã",
      saveSettings: "Lưu cài đặt",
      qrModalTitle: "Mã QR Lớp học",
      qrModalSub: "Chiếu lên màn hình hoặc in ra để học viên quét bằng camera điện thoại.",
      qrDisabledNote: "Tính năng tham gia bằng mã hiện đang tắt trong Cài đặt lớp học.",
      copyLink: "Sao chép liên kết",
      copiedLink: "Đã sao chép",
      downloadQrPng: "Tải ảnh QR để in",
      qrScanBanner: "QUÉT MÃ ĐỂ VÀO LỚP",
      qrOrEnterCode: "Hoặc nhập mã lớp:",
      qrCameraDenied: "Không mở được camera. Vui lòng tải ảnh mã QR lên.",
      qrNoCodeFound: "Không tìm thấy mã QR hợp lệ trong ảnh.",
      qrImageReadError: "Không thể đọc tệp ảnh này.",
      qrPointCamera: "Hướng camera về phía mã QR của lớp học…",
      qrStopCamera: "Tắt camera",
      qrStartCamera: "Quét bằng camera",
      qrUploadImage: "Tải ảnh mã QR",
      joinNotFoundTitle: "Không tìm thấy lớp học",
      joinNotFoundBody: "Không có lớp học nào khớp với mã",
      goToClassrooms: "Về danh sách lớp học",
      alreadyEnrolled: "Bạn đã tham gia lớp này",
      openClassroom: "Mở lớp học",
      joinDisabledAlert: "Tính năng vào lớp bằng mã hoặc QR hiện đang tạm tắt.",
      joinClassroomBtn: "Tham gia lớp học",
      unableJoinError: "Không thể tham gia lớp học",
      unableEnrollError: "Không thể thêm học viên",
      bulkEnrollError: "Thêm hàng loạt không thành công",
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
      sfxOn: "Âm thanh bật",
      sfxOff: "Âm thanh tắt",
      maskedExampleNote: "Từ cần tìm đã được ẩn trong ví dụ",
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
      reviewSaveFailed: "Không thể lưu lượt ôn. Vui lòng thử lại.",
      undoFailed: "Không thể hoàn tác lượt ôn vừa rồi. Vui lòng thử lại.",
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
      emptyTestsTitle: "Chưa có đề thi thử nào",
      emptyTestsDesc: "Các đề luyện thi IELTS đã xuất bản sẽ hiển thị tại đây.",
      builderEyebrow: "Trình tạo đề IELTS",
      editTestTitle: "Chỉnh sửa đề thi thử IELTS",
      createTestTitle: "Tạo đề thi thử IELTS",
      builderSubtitle: "Thiết lập âm thanh Nghe, bài Đọc nhiều đoạn, biểu đồ Viết Task 1, đề Task 2 và các phần Nói.",
      saveChangesBtn: "Lưu thay đổi",
      publishMockTestBtn: "Xuất bản đề thi",
      testTitleLabel: "Tên đề thi",
      testTitlePh: "Đề thi thử IELTS Academic 2",
      moduleLabel: "Dạng đề IELTS",
      descriptionLabel: "Mô tả",
      durationMinLabel: "Thời lượng (phút)",
      uploadAudioLabel: "Tải âm thanh",
      addGroupPassage: "Thêm phần / đoạn văn",
      transcriptLabel: "Lời thoại bài Nghe (tùy chọn, chỉ hiện ở chế độ Luyện tập)",
      transcriptPh: "Dán lời thoại bài nghe để học viên đối chiếu khi luyện tập...",
      attachChartMap: "Đính kèm biểu đồ / bản đồ",
      passagePromptLabel: "Đoạn văn / Đề bài Viết / Thẻ gợi ý Nói",
      questionPromptPh: "Nội dung câu hỏi",
      answersPipePh: "Đáp án cách nhau bởi |",
      removeQuestionLabel: "Xóa câu hỏi",
      addQuestionLabel: "Thêm câu hỏi",
      savingStatus: "Đang lưu...",
      saveStatusBtn: "Lưu",
      offlineBackupStatus: "Đã lưu tạm ngoại tuyến",
      savedStatus: "Đã lưu",
      playingAudio: "Đang phát...",
      playedAudio: "Đã phát",
      playExamAudio: "Phát âm thanh bài thi",
      passageTab: "Bài đọc",
      promptChartTab: "Đề bài & Biểu đồ",
      questionsTab: "Câu hỏi",
      yourEssayTab: "Bài viết của bạn",
      spellcheckLabel: "Soát chính tả",
      typeAnswerPh: "Nhập câu trả lời...",
      essayDraftPh: "Bắt đầu viết bài tại đây — hệ thống tự động lưu...",
      shortcutNextQ: "Chuyển sang câu tiếp theo trong kỹ năng hiện tại",
      shortcutPrevQ: "Quay lại câu trước trong kỹ năng hiện tại",
      shortcutFlagQ: "Đánh dấu / bỏ đánh dấu câu đang xem",
      shortcutHighlight: "Tô sáng đoạn văn đang chọn",
      answeredOf: "đã trả lời",
      flaggedUnit: "đã đánh dấu",
      leftUnit: "chưa làm",
      completeBadge: "Hoàn thành",
      savedToHighlights: "Đã lưu vào Từ vựng luyện thi",
      alreadyInHighlights: "Đã có trong Từ vựng luyện thi",
      submitFailed: "Không thể nộp bài lúc này. Câu trả lời vẫn được giữ trên thiết bị — vui lòng thử lại.",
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
      skillFilterLabel: "Kỹ năng",
      skillGrammar: "Ngữ pháp",
      skillVocabulary: "Từ vựng",
      skillMixed: "Tổng hợp",
      studentTitle: "Bài tập & Kiểm tra",
      studentSubtitle: "Tất cả bài tập, bài luyện và đề kiểm tra không thuộc IELTS từ các lớp học của bạn.",
      studentEmptyTitle: "Chưa có bài tập hay bài kiểm tra nào",
      studentEmptyDesc: "Khi giáo viên giao bài trong lớp, danh sách sẽ xuất hiện tại đây.",
      openAction: "Bắt đầu",
      viewFeedback: "Xem nhận xét",
      continueWork: "Làm tiếp",
      builderEyebrow: "Trình tạo bài tập",
      editExerciseTitle: "Chỉnh sửa bài tập",
      createExerciseTitle: "Tạo bài tập mới",
      builderSubtitle: "Tạo câu hỏi trắc nghiệm, bài viết, tệp nghe hoặc đính kèm phiếu bài tập.",
      importQuestions: "Nhập câu hỏi",
      saveExercise: "Lưu bài tập",
      exerciseTitleLabel: "Tiêu đề bài tập",
      exerciseTitlePh: "vd: Bài đọc tuần 4: Thích ứng khí hậu",
      skillFocus: "Kỹ năng trọng tâm",
      levelLabel: "Trình độ",
      studentInstructions: "Hướng dẫn cho học viên",
      includeWorksheet: "Kèm phiếu bài tập tải về",
      worksheetAttached: "Đã đính kèm",
      replaceWorksheet: "Thay phiếu bài tập",
      uploadWorksheet: "Tải phiếu bài tập",
      groupHeading: "Nhóm",
      untitledSection: "Phần chưa đặt tên",
      attachMedia: "Đính kèm tệp",
      sectionTitle: "Tiêu đề phần",
      sectionInstructions: "Hướng dẫn phần",
      passageOptional: "Đoạn văn / Đề bài (không bắt buộc)",
      passagePh: "Dán bài đọc, lời thoại hoặc đề bài viết...",
      questionLabel: "Câu hỏi",
      promptLabel: "Nội dung câu hỏi",
      promptPh: "Nhập nội dung câu hỏi...",
      optionPrefix: "Phương án",
      acceptedAnswersLabel: "Đáp án chấp nhận — ngăn cách bằng |",
      acceptedAnswersPh: "vd: A  hoặc  analyse|analyze",
      maxWordsOptional: "Số từ tối đa (tùy chọn)",
      pointsLabel: "Điểm",
      addQuestion: "Thêm câu hỏi",
      addGroup: "Thêm nhóm câu hỏi",
      importModalTitle: "Nhập câu hỏi hàng loạt",
      importModalSub: "Dán dữ liệu hoặc dùng mẫu có sẵn để thêm nhanh nhóm câu hỏi.",
      importPayload: "Dữ liệu câu hỏi",
      importAutoCheck: "Tự động kiểm tra trước khi thêm vào bài tập.",
      validateAppend: "Thêm câu hỏi",
      enterTitleError: "Vui lòng nhập tiêu đề bài tập.",
      assignmentEyebrow: "Bài tập",
      answerCarefully: "Trả lời cẩn thận tất cả câu hỏi trước khi nộp bài.",
      attachedWorksheetLabel: "Phiếu bài tập đính kèm",
      openWorksheet: "Mở phiếu bài tập",
      attachCompletedFile: "Đính kèm bài đã làm",
      draftSaved: "Đã lưu bản nháp!",
      saveDraft: "Lưu nháp",
      submitAssignment: "Nộp bài",
      maxWordsHint: "Tối đa",
      essayPlaceholder: "Viết bài luận hoặc câu trả lời dài tại đây...",
      wordsUnit: "từ",
      uploadResponseFile: "Tải tệp bài làm",
      typeAnswerPh: "Nhập câu trả lời...",
      opensAtPrefix: "Mở lúc",
      deadlinePassed: "Đã quá hạn nộp bài tập này.",
      timeLimitExpired: "Đã hết thời gian làm bài.",
      timeRemainingLabel: "Thời gian còn lại",
      lateAllowedHint: "Cho phép nộp muộn",
      noLateHint: "Không nhận nộp muộn",
      notOpenYet: "Bài tập này chưa mở.",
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
      oldestFirst: "Cũ nhất",
      newestFirst: "Mới nhất",
      submittedPrefix: "Đã nộp",
      unsavedChanges: "Chưa lưu · Ctrl+S",
      saveDraft: "Lưu nháp",
      requestRevision: "Yêu cầu sửa lại",
      publishGrade: "Công bố điểm",
      publishReport: "Công bố kết quả",
      publishAndNext: "Công bố & Tiếp theo",
      previewTrf: "Xem trước phiếu điểm",
      objectiveScoreLabel: "Điểm tự động (kèm điều chỉnh của giáo viên)",
      overrideLabel: "Điều chỉnh",
      autoLabel: "Tự động",
      overrideCorrectTitle: "Đánh dấu đúng",
      overrideIncorrectTitle: "Đánh dấu sai",
      studentLabel: "Học viên",
      noAnswer: "Chưa trả lời",
      acceptedKeyLabel: "Đáp án chấp nhận",
      overrideNotePh: "Ghi chú lý do điều chỉnh...",
      rubricWritingTitle: "Thang điểm Viết IELTS",
      overallFeedbackLabel: "Nhận xét tổng quát của giáo viên",
      overallFeedbackPh: "Tóm tắt điểm mạnh và trọng tâm cần cải thiện cho bản tiếp theo...",
      revisionNoteLabel: "Ghi chú lần chấm (không bắt buộc)",
      revisionNotePh: "vd: Đã chấm lại sau khi làm rõ đoạn kết",
      attachAnnotatedFile: "Đính kèm tệp đã sửa",
      revisionHistory: "Lịch sử chấm bài",
      backToQueue: "← Quay lại hàng chờ chấm",
      gradePublishedMsg: "Đã công bố điểm và nhận xét cho học viên!",
      revisionRequestedMsg: "Đã gửi yêu cầu sửa lại.",
      draftSavedMsg: "Đã lưu bản nháp (Ctrl+S).",
      overrideHintPrefix: "Bấm ✓ hoặc ✗ để điều chỉnh điểm câu hỏi. Band được cập nhật ngay bên trên.",
      overrideCountUnit: "điều chỉnh",
      keyLabel: "Đáp án",
      listeningTab: "Nghe",
      readingTab: "Đọc",
      writingTab: "Viết",
      speakingTab: "Nói",
      historyTab: "Lịch sử",
      underLengthPenalty: "Chưa đủ số từ tối thiểu",
      noAudioUploaded: "Chưa có bản ghi âm nào.",
      noRevisionsYet: "Chưa có phiên bản lưu nào. Lưu nháp hoặc công bố sẽ tạo bản lưu.",
      examinerSummaryLabel: "Nhận xét tổng kết của giám khảo",
      examinerSummaryPh: "Đưa ra các bước hành động cụ thể giúp học viên đạt band mục tiêu...",
      provisionalLabel: "Tạm tính",
      overallBandLabel: "Band tổng",
      writingWeightLabel: "Viết (1:2)",
      task1RubricWeight: "Viết Task 1 (1/3 điểm)",
      task2RubricWeight: "Viết Task 2 (2/3 điểm)",
      speakingRubricTitle: "Thang điểm Nói",
      selectToAnnotate: "Chọn một đoạn văn bản bên dưới để gắn nhận xét trực tiếp. Bấm vào vùng tô màu để xem chồng lấp.",
      inlineFeedbackNotes: "Nhận xét trực tiếp",
      noWrittenResponse: "Chưa có bài viết nào được nộp.",
      annotatingPrefix: "Đang nhận xét",
      infoPraise: "Gợi ý / Khen ngợi",
      minorIssue: "Lỗi nhẹ",
      majorError: "Lỗi nghiêm trọng",
      quickCommentBank: "Ngân hàng nhận xét nhanh",
      writeFeedbackPh: "Viết nhận xét cụ thể, dễ áp dụng...",
      suggestedRewritePh: "Gợi ý viết lại (không bắt buộc)...",
      addAnnotation: "Thêm nhận xét",
      suggestionPrefix: "Gợi ý",
      majorBadge: "Lỗi nặng",
      speedLabel: "Tốc độ",
      pinCommentPh: "Ghim nhận xét tại thời điểm đang phát...",
      pinTime: "Ghim mốc giờ",
      audioNotesUnit: "ghi chú âm thanh",
      savingLabel: "Đang lưu...",
      pronunciationOpt: "Phát âm",
      fluencyOpt: "Lưu loát / Mạch lạc",
      lexicalOpt: "Từ vựng",
      grammarOpt: "Ngữ pháp",
      praiseOpt: "Điểm mạnh / Khen ngợi",
      draftLabel: "Bản nháp",
      blankLabel: "Trống",
      savedSnippets: "Mẫu nhận xét đã lưu",
      deleteSnippet: "Xóa mẫu nhận xét",
      editAnnotation: "Sửa ghi chú",
      removeAnnotation: "Xóa ghi chú",
      overlappingNotes: "ghi chú chồng nhau — nhấn để xem tất cả",
      voiceFeedbackDefault: "Nhận xét bằng giọng nói",
      acceptedByTeacher: "Giáo viên chấp nhận",
      markedIncorrectByTeacher: "Giáo viên đánh dấu sai",
      acceptedByExaminer: "Giám khảo chấp nhận",
      markedIncorrectByExaminer: "Giám khảo đánh dấu sai",
      studentRecording: "Bản ghi của học viên",
      uploadFailed: "Tải lên thất bại",
      saveGradeFailed: "Lưu điểm thất bại",
      task1ChartAlt: "Biểu đồ tham khảo Task 1",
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
    admin: {
      eyebrow: "Quản trị hệ thống",
      subtitle: "Tùy chỉnh thương hiệu, giao diện, tên mục, chính sách, người dùng và lớp học.",
      tabOverview: "Tổng quan",
      tabStyling: "Giao diện & Thương hiệu",
      tabSections: "Tên các mục",
      tabControls: "Cài đặt hệ thống",
      tabUsers: "Người dùng",
      tabClassrooms: "Lớp học",
      tabAudit: "Nhật ký",
      totalUsers: "Tổng người dùng",
      classrooms: "Lớp học",
      ieltsTests: "Đề IELTS",
      vocabDecks: "Bộ từ vựng",
      localUploads: "Dung lượng tải lên",
      storedFilesUnit: "tệp đã lưu",
      activeConfigTitle: "Cấu hình hệ thống hiện tại",
      activeConfigSub: "Thương hiệu và các công tắc chính sách đang áp dụng cho",
      backupDb: "Sao lưu dữ liệu",
      customizeUi: "Tùy chỉnh giao diện",
      managePolicies: "Quản lý chính sách",
      selfRegLabel: "Tự đăng ký",
      enabled: "Đang bật",
      disabled: "Đang tắt",
      visible: "Hiển thị",
      hidden: "Đang ẩn",
      defaultVoiceLabel: "Giọng đọc mặc định",
      usEnglish: "Anh - Mỹ (US)",
      ukEnglish: "Anh - Anh (UK)",
      maxUploadLabel: "Giới hạn tải tệp",
      bandTableTitle: "Bảng quy đổi điểm Band IELTS",
      brandIdentityTitle: "Nhận diện thương hiệu & Thông báo chung",
      brandName: "Tên thương hiệu",
      brandTagline: "Khẩu hiệu",
      customLogoLabel: "Logo tùy chỉnh",
      customFaviconLabel: "Biểu tượng tab (Favicon)",
      uploading: "Đang tải lên...",
      replaceLogo: "Đổi logo",
      uploadLogo: "Tải logo",
      replaceIcon: "Đổi biểu tượng",
      uploadIcon: "Tải biểu tượng",
      announcementBanner: "Biểu ngữ thông báo toàn hệ thống",
      announcementPlaceholder: "Thông báo ngắn hiển thị ở đầu mọi trang (không bắt buộc)...",
      toneLabel: "Màu sắc",
      toneInfo: "Thông tin",
      toneWarning: "Cảnh báo",
      toneSuccess: "Thành công",
      colorPaletteTitle: "Bảng màu & Bộ phối sẵn",
      primaryColor: "Màu chính",
      secondaryColor: "Màu phụ",
      accentColor: "Màu nhấn",
      borderRadius: "Bo góc",
      radiusSharp: "Sắc cạnh",
      radiusRounded: "Bo tròn",
      radiusPill: "Mềm mại",
      fontScale: "Cỡ chữ",
      scaleCompact: "Gọn",
      scaleDefault: "Mặc định",
      scaleComfortable: "Lớn",
      colorMode: "Chế độ sáng/tối",
      modeLight: "Sáng",
      modeDark: "Tối",
      modeSystem: "Theo thiết bị",
      resetAllDefaults: "Khôi phục mặc định",
      saveStylingLive: "Lưu & Áp dụng ngay",
      liveThemePreview: "Xem trước giao diện",
      sampleCardTitle: "Thẻ bài tập mẫu",
      sampleCardDesc: "Xem trước độ bo góc, thẻ màu nhấn và độ tương phản của nút chính.",
      secondaryBadge: "Màu phụ",
      accentBadge: "Điểm nhấn",
      primaryBtn: "Nút chính",
      sectionNamesTitle: "Tên các mục thanh bên",
      sectionNamesSub: "Đổi tên bất kỳ mục điều hướng nào trên toàn hệ thống.",
      restoreDefaultLabels: "Khôi phục tên mặc định",
      saveSectionNames: "Lưu tên mục",
      sidebarPreview: "Xem trước thanh bên",
      accessTogglesTitle: "Quyền truy cập & Tính năng",
      allowSelfReg: "Cho phép học viên tự đăng ký",
      enableJoinNewClasses: "Bật mã tham gia cho lớp học mới",
      enableVocabToggle: "Bật mục Từ vựng",
      enablePracticeToggle: "Bật chế độ Luyện tập IELTS (không bấm giờ)",
      enableNotesToggle: "Bật ngăn Ghi chú & Đánh dấu khi thi",
      defaultsLimitsTitle: "Mặc định & Giới hạn vận hành",
      defaultNewCardsLabel: "Số thẻ mới mặc định / ngày",
      maxUploadInputLabel: "Giới hạn dung lượng tệp tải lên (MB)",
      maxUploadInputHint: "Áp dụng cho tài liệu, ghi âm, phiếu bài tập và tệp đính kèm.",
      defaultVoiceInputLabel: "Giọng phát âm mặc định",
      maintenanceNoticeLabel: "Thông báo bảo trì (chỉ hiện với Giáo viên & Học viên)",
      maintenancePlaceholder: "vd: Hệ thống sao lưu tối nay — vui lòng nộp bài trước giờ bảo trì.",
      saveControls: "Lưu cài đặt",
      colClassroom: "Lớp học",
      colTeacher: "Giáo viên",
      colStudents: "Học viên",
      colJoinCode: "Mã lớp",
      colStatus: "Trạng thái",
      colActions: "Thao tác",
      archived: "Đã lưu trữ",
      active: "Hoạt động",
      joinOpen: "Mở tham gia",
      joinLocked: "Đã khóa mã",
      lockJoin: "Khóa mã",
      openJoin: "Mở mã",
      archive: "Lưu trữ",
      unarchive: "Bỏ lưu trữ",
      colTime: "Thời gian",
      colActor: "Người thực hiện",
      colAction: "Hành động",
      colTarget: "Đối tượng",
      colDetails: "Chi tiết",
      noAuditLogs: "Chưa có thao tác quản trị nào được ghi nhận.",
      tempPassword: "Mật khẩu tạm",
      roleLabel: "Vai trò",
      createAccount: "Tạo tài khoản",
      colName: "Họ tên",
      resetPassword: "Đặt lại mật khẩu",
      disable: "Vô hiệu hóa",
      enable: "Kích hoạt",
      resetPasswordTitle: "Đặt lại mật khẩu người dùng",
      newPassword: "Mật khẩu mới",
      newPasswordHint: "Tối thiểu 8 ký tự. Các phiên đăng nhập hiện tại của người dùng này sẽ bị đăng xuất.",
      shareTempPasswordNote: "Hãy gửi mật khẩu tạm này cho người dùng một cách an toàn.",
      updatePassword: "Cập nhật mật khẩu",
      passwordUpdatedFor: "Đã cập nhật mật khẩu cho",
      settingsSavedSuffix: "đã được lưu và áp dụng ngay.",
      defaultsResetMsg: "Đã khôi phục toàn bộ giao diện, nhãn mục và cài đặt về mặc định.",
      networkSaveError: "Lỗi mạng khi lưu cài đặt.",
      uploadAssetFailed: "Tải ảnh thất bại.",
      createUserFailed: "Không thể tạo tài khoản",
      updateStatusFailed: "Không thể cập nhật trạng thái tài khoản",
      updateRoleFailed: "Không thể cập nhật vai trò",
      resetPasswordFailed: "Không thể đặt lại mật khẩu",
      saveSettingsFailed: "Không thể lưu cài đặt",
      resetDefaultsFailed: "Không thể khôi phục mặc định",
    },
    reports: {
      backToPrefix: "Quay lại",
      submissionEyebrow: "Xem lại bài nộp",
      submittedPrefix: "Đã nộp",
      reviseResubmit: "Sửa & Nộp lại",
      teacherSummary: "Tổng kết nhận xét của giáo viên",
      downloadAnnotatedFile: "Tải tệp đã sửa",
      correct: "Đúng",
      incorrect: "Sai",
      yourAnswer: "Câu trả lời của bạn",
      blank: "Trống",
      acceptedPrefix: "Đáp án chấp nhận",
      rubricBreakdown: "Phân tích thang điểm IELTS",
      gradeHistory: "Lịch sử chấm điểm",
      backToIelts: "Quay lại Luyện thi IELTS",
      openInGradingStudio: "Mở trang chấm bài",
      trfTitle: "Phiếu kết quả luyện thi",
      candidateLabel: "Thí sinh",
      pendingReview: "Chờ chấm",
      criteriaCount: "4 tiêu chí",
      pendingBanner: "Điểm Nghe & Đọc đã chấm tự động. Điểm Viết & Nói sẽ hiển thị sau khi giáo viên hoàn tất chấm bài.",
      annotatedFile: "Tệp đã sửa",
      teacherNotesSummary: "Tóm tắt ghi chú giáo viên",
      skillProfile: "Hồ sơ 4 kỹ năng",
      criterionComparison: "So sánh tiêu chí",
      examinerSummary: "Tổng kết & Bước tiếp theo",
      noSummaryYet: "Giáo viên chưa công bố nhận xét tổng kết. Sau khi chấm xong, lời khuyên và ghi chú sẽ hiển thị tại đây.",
      writingReviewTitle: "Bài viết & Nhận xét trực tiếp",
      rubricPending: "Điểm tiêu chí đang chờ giáo viên chấm.",
      speakingReviewTitle: "Bài nói & Ghi chú theo mốc thời gian",
      noAudioAttached: "Chưa có bản ghi âm nào đính kèm.",
      reportHistory: "Lịch sử phiếu điểm",
      nameSheetLabel: "Họ và tên",
      dateSheetLabel: "Ngày",
      printPdf: "In / Lưu PDF",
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

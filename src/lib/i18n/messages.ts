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
    studentSingular: string;
    loading: string;
    off: string;
    errorTitle: string;
    errorDesc: string;
    tryAgain: string;
    goDashboard: string;
    online: string;
    offline: string;
    onlineNow: string;
    statusCol: string;
    onlineStudentsTitle: string;
    noStudentsOnline: string;
    mins: string;
    previous: string;
    next: string;
    reset: string;
    deployedVersionLabel: string;
    loadingPageLabel: string;
    errorRefPrefix: string;
    copied: string;
  };
  roles: {
    ADMIN: string;
    TEACHER: string;
    STUDENT: string;
    generalStudent: string;
    ieltsStudent: string;
    oneOnOne: string;
    workspaceAdmin: string;
    workspaceTeacher: string;
    workspaceStudent: string;
  };
  nav: {
    dashboard: string;
    schedule: string;
    classrooms: string;
    exercises: string;
    grading: string;
    gradingShort: string;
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
    quickSearch: string;
    quickSearchPlaceholder: string;
    quickSearchHint: string;
    quickSearchEmpty: string;
    quickSearchError: string;
    quickSearchPlaceholderStudent: string;
    quickJumpHeading: string;
    quickJumpBadge: string;
    openMenuLabel: string;
    closeMenuLabel: string;
    primaryNavLabel: string;
    mobileNavLabel: string;
    skipToMain: string;
    unreadNotificationsLabel: string;
    toggleColorModeLabel: string;
    closeModalLabel: string;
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
    inviteCodeLabel: string;
    inviteCodePlaceholder: string;
    inviteCodeHint: string;
    passwordRule: string;
    createPasswordPlaceholder: string;
    creatingAccount: string;
    alreadyHaveAccount: string;
    forgotPasswordLink: string;
    forgotTitle: string;
    forgotSubtitle: string;
    forgotError: string;
    smtpUnavailableHelp: string;
    resetEmailSentTitle: string;
    resetEmailSentBody: string;
    sendResetLinkBtn: string;
    resetTitle: string;
    resetSubtitle: string;
    resetInvalidError: string;
    requestNewResetLink: string;
    passwordResetSuccessMsg: string;
    goToVerifyEmail: string;
    verifyEmailTitle: string;
    verifyEmailSubtitle: string;
    verifyEmailSentTo: string;
    verifyingEmail: string;
    emailVerifiedTitle: string;
    emailVerifiedBody: string;
    verifyInvalidError: string;
    enterSixDigitCode: string;
    verificationCodeLabel: string;
    verifyEmailBtn: string;
    resendVerificationBtn: string;
    verificationResentMsg: string;
    resendError: string;
    verifyBannerText: string;
    enterCodeBtn: string;
    resendShort: string;
    resendCooldownShort: string;
    registrationDisabled: string;
    backToSignIn: string;
    signInFailed: string;
    networkSignInError: string;
    unableCreateAccount: string;
    networkRegisterError: string;
    unableCompleteSetup: string;
    networkSetupError: string;
    verificationEmailDelayed: string;
    errors: {
      RATE_LIMITED: string;
      INVALID_BODY: string;
      INVALID_CREDENTIALS: string;
      EMAIL_NOT_VERIFIED: string;
      LOGIN_SERVER_ERROR: string;
      SETUP_REQUIRED: string;
      SELF_REGISTRATION_DISABLED: string;
      INVALID_REGISTER_DETAILS: string;
      EMAIL_ALREADY_EXISTS: string;
      INVALID_INVITE_CODE: string;
      CLASSROOM_JOIN_DISABLED: string;
      REGISTER_SERVER_ERROR: string;
      SMTP_NOT_CONFIGURED: string;
      INVALID_EMAIL: string;
      FORGOT_SERVER_ERROR: string;
      INVALID_RESET_DETAILS: string;
      RESET_TOKEN_INVALID: string;
      RESET_TOKEN_USED: string;
      RESET_SERVER_ERROR: string;
      SETUP_ALREADY_COMPLETED: string;
      INVALID_SETUP_DETAILS: string;
      SETUP_SERVER_ERROR: string;
      VERIFY_INVALID_REQUEST: string;
      VERIFY_LINK_INVALID: string;
      VERIFY_CODE_FORMAT: string;
      VERIFY_CODE_INVALID: string;
      VERIFY_MISSING_INPUT: string;
      ACCOUNT_INACTIVE: string;
      VERIFY_CODE_USED: string;
      VERIFY_SERVER_ERROR: string;
      RESEND_COOLDOWN: string;
      MAIL_DELIVERY_FAILED: string;
      RESEND_SERVER_ERROR: string;
    };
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
    assignedTeacher: string;
    oneOnOneMode: string;
    pendingClassRequest: string;
    pendingTeacherApproval: string;
    pendingAdminApproval: string;
    noUpcomingWork: string;
    inactiveStudentsTitle: string;
    inactiveStudentsSub: string;
    exerciseUnitSingular: string;
    listeningShortPrefix: string;
    readingShortPrefix: string;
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
    scheduleSession: string;
    editSession: string;
    sessionModalSub: string;
    sessionTitle: string;
    sessionTitlePh: string;
    sessionDate: string;
    startTime: string;
    endTime: string;
    meetingLink: string;
    meetingLinkPh: string;
    locationLabel: string;
    locationPh: string;
    repeatWeekly: string;
    repeatOnce: string;
    repeatWeeksUnit: string;
    joinMeeting: string;
    linkCopied: string;
    liveNow: string;
    monthView: string;
    agendaView: string;
    today: string;
    upcomingClasses: string;
    noSessionsYet: string;
    noEventsOnDay: string;
    scheduledClassBadge: string;
    deadlineBadge: string;
    deleteSessionConfirm: string;
    sessionSaved: string;
    saveSessionError: string;
    deleteSessionError: string;
    invalidSessionTimeError: string;
    viewFullSchedule: string;
    weekdaysCsv: string;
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
    openDateOptional: string;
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
    teacherCodeTitle: string;
    teacherCodeHint: string;
    copyCode: string;
    copiedCode: string;
    generalStudentsTitle: string;
    generalStudentsSub: string;
    noGeneralStudents: string;
    assignedTeacherLabel: string;
    oneOnOneTutoring: string;
    pendingRequestsTitle: string;
    pendingRequestsSub: string;
    ieltsJoinRequestLabel: string;
    classSwitchRequestLabel: string;
    approveBtn: string;
    rejectBtn: string;
    fromClassLabel: string;
    toClassLabel: string;
    myPendingRequestsTitle: string;
    ieltsJoinPendingNotice: string;
    switchPendingNotice: string;
    singleClassNote: string;
    requestApprovedMsg: string;
    requestRejectedMsg: string;
    requestActionFailed: string;
    rosterEyebrow: string;
    rosterTitle: string;
    rosterSubtitle: string;
    backToClassPrefix: string;
    removeStudentError: string;
    bulkEnrollPartialNote: string;
    regenerateCodeError: string;
    previousMonth: string;
    nextMonth: string;
    postAnnouncementError: string;
    postReplyError: string;
    deleteReplyError: string;
    archivedToggle: string;
    dangerZoneTitle: string;
    deleteClassroom: string;
    deleteClassroomSub: string;
    deleteClassroomConfirmTitle: string;
    deleteClassroomConfirmBody: string;
    deleteClassroomError: string;
    removeStudentConfirmTitle: string;
    removeStudentConfirmBody: string;
    removeStudentBtn: string;
    pinAnnouncement: string;
    unpinAnnouncement: string;
    editAnnouncement: string;
    deleteAnnouncement: string;
    updateAnnouncementError: string;
    deleteAnnouncementError: string;
    deleteAnnouncementConfirmTitle: string;
    deleteAnnouncementConfirmBody: string;
    editAssignmentTitle: string;
    maxAttemptsLabel: string;
    updateAssignmentError: string;
    unassignBtn: string;
    unassignConfirmTitle: string;
    unassignConfirmBody: string;
    unassignError: string;
    cancelRequestBtn: string;
    requestCancelledMsg: string;
    deleteSessionConfirmBody: string;
    joinGroupPromptTitle: string;
    joinGroupPromptDesc: string;
    analyticsEyebrow: string;
    analyticsTitle: string;
    analyticsSubtitle: string;
    analyticsGradedMocks: string;
    analyticsMeanBand: string;
    analyticsAvgBySkill: string;
    analyticsAssignmentCompletion: string;
    analyticsMostMissedTitle: string;
    analyticsMostMissedSub: string;
    analyticsTrackedItems: string;
    analyticsMostMissedEmpty: string;
    analyticsColItem: string;
    analyticsColSkill: string;
    analyticsColType: string;
    analyticsColQuestion: string;
    analyticsColCorrect: string;
    analyticsColAccuracy: string;
    sectionsNavLabel: string;
    noEnrolledStudentsTitle: string;
    noAnnouncementsYet: string;
    analyticsItemPrefix: string;
    archivedSectionLabel: string;
    noAvailableExercises: string;
    createExerciseLink: string;
    noAvailableTests: string;
    createTestLink: string;
    filterAll: string;
    filterCommunication: string;
    filterIelts: string;
    communicationClassBadge: string;
    searchPlaceholder: string;
    clearFilters: string;
    classroomsSectionTitle: string;
    noMatchingClassrooms: string;
    noMatchingOneOnOne: string;
    joinModeClassroom: string;
    joinModeTeacher: string;
    teacherCodeInputLabel: string;
    teacherCodeInputHint: string;
    connectTeacherBtn: string;
    teacherCodeConnectedNotice: string;
    teacherCodeAlreadyConnectedNotice: string;
    teacherCodeBlockedByClassNote: string;
    oneOnOneIeltsTutoring: string;
    joinErrorInvalidCode: string;
    joinErrorCodeNotFound: string;
    joinErrorAlreadyInClassroom: string;
    joinErrorAlreadyAssignedOtherTeacher: string;
    joinErrorClassroomArchived: string;
    joinErrorClassroomLocked: string;
    joinErrorRequestAlreadyPending: string;
    joinErrorFailed: string;
    joinErrorRateLimited: string;
    joinStudentOnlyNotice: string;
    titleMinLengthError: string;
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
    learningRateTitle: string;
    past30Days: string;
    past7Days: string;
    past3Days: string;
    perDayUnit: string;
    activeDaysUnit: string;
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
    exampleTranslation: string;
    exampleTranslationPh: string;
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
    slowAudio: string;
    loadingAudio: string;
    playingAudio: string;
    listenSlow: string;
    listenExample: string;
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
    typeExampleMode: string;
    examplePromptLabel: string;
    typeExamplePlaceholder: string;
    practiceTypeExample: string;
    hideTypeExample: string;
    exampleAccuracyLabel: string;
    exampleHintBtn: string;
    listenExampleHint: string;
    multipleChoice: string;
    termLabel: string;
    definitionLabel: string;
    correctLabel: string;
    correctBang: string;
    incorrectBang: string;
    matchCorrectFeedback: string;
    matchWrongFeedback: string;
    exampleHiddenNotice: string;
    inlineExampleNeedsWork: string;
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
    betweenColumns: string;
    columnOrderLabel: string;
    addColumnLabel: string;
    moreColumns: string;
    detectedFormatPrefix: string;
    columnsUnit: string;
    applyBtn: string;
    skipDuplicates: string;
    alreadyInDeck: string;
    duplicateBadge: string;
    restoreSkipped: string;
    linesSkipped: string;
    previewTruncatedNote: string;
    excludeCard: string;
    selectCards: string;
    doneSelecting: string;
    selectAll: string;
    deselectAll: string;
    selectedCount: string;
    copyToDeck: string;
    moveToDeck: string;
    deleteSelected: string;
    confirmBulkDelete: string;
    chooseTargetDeck: string;
    noOtherDecks: string;
    bulkCopiedMsg: string;
    bulkMovedMsg: string;
    bulkDeletedMsg: string;
    betweenTermExample: string;
    exampleSepNone: string;
    pipeSep: string;
    autoDetectPosToggle: string;
    importGuideToggle: string;
    importFormatLabel: string;
    includeExampleToggle: string;
    includeExampleViToggle: string;
    exampleViDivider: string;
    customSepPlaceholder: string;
    previewEmptyTitle: string;
    previewEmptyDesc: string;
    autoPosHint: string;
    frontSide: string;
    collocationsLabel: string;
    backSide: string;
    exampleLabel: string;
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
    generalStudentsVisibility: string;
    generalStudentsBadge: string;
    directStudentVisibility: string;
    personalDeckBadge: string;
    shuffle: string;
    noCardsYet: string;
    modeShadowing: string;
    modeShadowingDesc: string;
    shadowingWord: string;
    shadowingExample: string;
    shadowingStepListen: string;
    shadowingStepRecord: string;
    shadowingStepCompare: string;
    shadowingRecord: string;
    shadowingReRecord: string;
    shadowingStop: string;
    shadowingMyVoice: string;
    shadowingCompareBoth: string;
    shadowingCheckBtn: string;
    shadowingChecking: string;
    shadowingHeardPrefix: string;
    shadowingCheckUnavailable: string;
    shadowingCheckFailed: string;
    shadowingNoSpeechDetected: string;
    shadowingMicUnsupported: string;
    shadowingMicDenied: string;
    modeAudioLoop: string;
    modeAudioLoopDesc: string;
    audioLoopPlay: string;
    audioLoopPause: string;
    audioLoopRepeat: string;
    audioLoopPauseLabel: string;
    audioLoopIncludeExample: string;
    audioLoopReady: string;
    audioLoopSpeakingTerm: string;
    audioLoopRecallPause: string;
    audioLoopSpeakingExample: string;
    weeklyGoalTitle: string;
    weeklyGoalDone: string;
    weeklyGoalSaveError: string;
    editGoal: string;
    weeklyReviewsLabel: string;
    weeklyDaysLabel: string;
    weeklyReviewsTarget: string;
    weeklyDaysTarget: string;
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
    printAndExport: string;
    startLearningBtn: string;
    otherStudyModes: string;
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
    deleteCardConfirmTitle: string;
    deleteCardConfirmBody: string;
    confirmDeleteDeck: string;
    deckSaved: string;
    defaultDeckDesc: string;
    selectClassroomError: string;
    deckSettingsSaveError: string;
    deckDeleteError: string;
    reviewSaveFailed: string;
    undoFailed: string;
    sectionDisabledTitle: string;
    sectionDisabledBody: string;
    returnToDashboard: string;
    printableFlashcardsTitle: string;
    printableFlashcardsHint: string;
    paperPreviewBadge: string;
    backToDeck: string;
    importedFlashcardsMsg: string;
    cardSaveError: string;
    cardDeleteError: string;
    createDeckError: string;
    selectCardAria: string;
    importFailedError: string;
    importNetworkError: string;
    newDeckTitlePh: string;
    moveColumnLeft: string;
    moveColumnRight: string;
    removeColumnAria: string;
    noMatchingCardsError: string;
    allCaughtUpTitle: string;
    allCaughtUpDueDesc: string;
    noHardWordsTitle: string;
    noHardWordsDesc: string;
    browseDecksBtn: string;
    studyFullDeckBtn: string;
    termPlaceholder: string;
    posPlaceholder: string;
    ipaUkLabel: string;
    ipaUsLabel: string;
    definitionPlaceholder: string;
    examplePlaceholder: string;
    scoreSaveFailed: string;
    fileReadError: string;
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
    skillUnitSingular: string;
    skillsUnit: string;
    singleSkillBadge: string;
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
    soundCheckTitle: string;
    micCheckTitle: string;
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
    playAudio: string;
    pauseAudio: string;
    rewind5s: string;
    forward5s: string;
    muteAudio: string;
    unmuteAudio: string;
    seekAudioLabel: string;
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
    importMockTestBtn: string;
    exportTestBtn: string;
    importModalTitle: string;
    importModalSubtitle: string;
    importTabPlainText: string;
    copyAiPrompt: string;
    aiPromptCopied: string;
    trySampleBtn: string;
    uploadFileBtn: string;
    plainTextHint: string;
    jsonImportHint: string;
    mergeSkillsOption: string;
    replaceAllOption: string;
    importPreviewTitle: string;
    importPreviewEmptyTitle: string;
    importPreviewEmptyDesc: string;
    nothingPastedYet: string;
    answersMatchedLabel: string;
    importParseError: string;
    importingTestBtn: string;
    importAndOpenBtn: string;
    loadIntoBuilderBtn: string;
    importedIntoBuilderMsg: string;
    bulkPasteQuestionsBtn: string;
    bulkPasteModalTitle: string;
    bulkDefaultTypeLabel: string;
    bulkQuestionsLabel: string;
    bulkAnswerKeyLabel: string;
    bulkPasteHint: string;
    replaceGroupBtn: string;
    appendQuestionsBtn: string;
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
    // PassageMarkOverlay
    markHighlight: string;
    markNote: string;
    markBookmark: string;
    markAddVocab: string;
    markSaveNote: string;
    markNotePlaceholder: string;
    markEditTitle: string;
    markMultiTitle: string;
    markEditNotePlaceholder: string;
    markEditNoteBtn: string;
    markRemoveBookmark: string;
    markAddBookmark: string;
    markRemove: string;
    drawerBookmarks: string;
    drawerNotes: string;
    drawerPad: string;
    drawerScratchpadPh: string;
    drawerBookmarksEmpty: string;
    drawerNotesEmpty: string;
    drawerJump: string;
    drawerGo: string;
    drawerClose: string;
    // SpeakingRecorder
    recPrep: string;
    recRecording: string;
    recPaused: string;
    recUploading: string;
    recSaved: string;
    recPrepHint: string;
    recResponseLimit: string;
    recStartCueCard: string;
    recRerecord: string;
    recRecordNow: string;
    recSkipPrep: string;
    recResume: string;
    recPause: string;
    recStopSave: string;
    recUploadAudio: string;
    recPreview: string;
    recRecordedFallback: string;
    recMicDenied: string;
    recUploadFailed: string;
    recTooShort: string;
    // ExamRunnerClient & Lobby & Builder & Report
    passageUnit: string;
    taskUnit: string;
    partUnit: string;
    questionUnit: string;
    selectToMarkHint: string;
    recommendedTimePrefix: string;
    paragraphsUnit: string;
    charsUnit: string;
    bookmarksNotesTooltip: string;
    saveProgressTooltip: string;
    resizePanesTooltip: string;
    examBadge: string;
    practiceBadge: string;
    lockedSectionSuffix: string;
    audioVolumeLabel: string;
    toggleContrastLabel: string;
    notOpenYet: string;
    deadlinePassed: string;
    noModesEnabled: string;
    unableToStart: string;
    titleRequiredError: string;
    saveTestFailed: string;
    deleteTestTitle: string;
    deleteTestBody: string;
    testFormatLabel: string;
    testFormatHint: string;
    presetFullTest: string;
    presetSingleSkill: string;
    listeningAudioModeLabel: string;
    audioModeSingle: string;
    audioModePerSection: string;
    audioModeSingleHint: string;
    audioModePerSectionHint: string;
    uploadSectionAudioLabel: string;
    removeAudioLabel: string;
    sectionsWithAudioUnit: string;
    playSectionAudio: string;
    assignNeedOneModeError: string;
    assignModesLabel: string;
    assignMaxAttemptsLabel: string;
    assignShowAnswerKeyLabel: string;
    duplicateTestBtn: string;
    duplicateTestError: string;
    filterFullTests: string;
    inProgressBannerTitle: string;
    continueAttemptBtn: string;
    searchTestsPh: string;
    allModulesOption: string;
    statusFilterLabel: string;
    allStatusesOption: string;
    publishedBadge: string;
    draftBadge: string;
    noMatchingTests: string;
    clearFiltersBtn: string;
    bestBandLabel: string;
    latestBandLabel: string;
    attemptsLeftLabel: string;
    noAttemptsLeftLabel: string;
    unsavedChangesBadge: string;
    textSizeLabel: string;
    moreActionsLabel: string;
    saveDraftBtn: string;
    autoNumberBtn: string;
    consolidatePartsBtn: string;
    mergeWithPrevBtn: string;
    mergeWithPrevShort: string;
    moveUpLabel: string;
    moveDownLabel: string;
    minWordsLabel: string;
    recommendedMinsLabel: string;
    prepSecLabel: string;
    talkSecLabel: string;
    explanationPh: string;
    explanationLabel: string;
    saveAndExitBtn: string;
    saveAndExitTooltip: string;
    sectionTimeUpMsg: string;
    moveToSkillBtn: string;
    diagramMapTab: string;
    listeningNotesTab: string;
    listeningNotesPromptLabel: string;
    prevPartBtn: string;
    nextPartBtn: string;
    compactViewBtn: string;
    detailedViewBtn: string;
    practiceAgainBtn: string;
    deleteTestError: string;
    uploadFailed: string;
    audioLoadError: string;
    micPermissionDenied: string;
    groupInstructionsLabel: string;
    groupInstructionsPh: string;
    optionsLabel: string;
    addOptionBtn: string;
    optionLabelPh: string;
    maxWordsLabel: string;
    objectiveReviewTitle: string;
    youPrefix: string;
    keyPrefix: string;
    adjustedShort: string;
    resumeExam: string;
    resumePractice: string;
    optionsValidationError: string;
    qTypeSingleChoice: string;
    qTypeMultipleChoice: string;
    qTypeTfng: string;
    qTypeYnng: string;
    qTypeMatchingHeadings: string;
    qTypeMatchingInfo: string;
    qTypeFillBlank: string;
    qTypeShortAnswer: string;
    qTypeSentenceCompletion: string;
    qTypeSummaryCompletion: string;
    qTypeTableCompletion: string;
    qTypeDiagramLabel: string;
    qTypeFreeWriting: string;
    qTypeSpeakingAudio: string;
    backToLibrary: string;
    attemptsExhaustedMsg: string;
    examModeNoListeningDesc: string;
    practiceModeNoListeningDesc: string;
    otherPartPlayingHint: string;
    speakingStillRecordingWarning: string;
    titleMinLengthError: string;
    copyFailedError: string;
    noMatchingItemsFilter: string;
    alreadyAssignedToLabel: string;
    multipleInProgressMsg: string;
    openLobbyToResume: string;
    stepSetupTitle: string;
    stepContentTitle: string;
    editDetailsBtn: string;
    hideDetailsBtn: string;
    selectAllSkillsBtn: string;
    onlyThisSkillBtn: string;
    transcriptToggleLabel: string;
    transcriptAddedBadge: string;
    transcriptAudioSelectLabel: string;
    transcriptPlainTextOption: string;
    transcriptAllCombinedOption: string;
    generateAllTranscriptsBtn: string;
    duplicateQuestionLabel: string;
    collapsePartLabel: string;
    expandPartLabel: string;
    questionPromptLabel: string;
    acceptedAnswersLabel: string;
    uploadingFileLabel: string;
    writingPromptLabel: string;
    speakingCueCardLabel: string;
    readingPassageLabel: string;
    itemUnitSingular: string;
    minUnitSingular: string;
    questionTypeAriaLabel: string;
    noMatchingTestsDesc: string;
    loadingExam: string;
    examErrorDesc: string;
    backToIelts: string;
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
    generalStudentsVisibility: string;
    sharedWithGeneral: string;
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
    uploadFailed: string;
    networkUploadError: string;
    deleteError: string;
    updateError: string;
    shareError: string;
    optimizeMediaLabel: string;
    optimizeMediaHint: string;
    optimizingMedia: string;
    uploadSuccessOptimized: string;
    uploadCancelled: string;
    cancelUpload: string;
    preparingPreview: string;
    pageOfLabel: string;
    singlePageMode: string;
    scrollAllMode: string;
    zoomInLabel: string;
    zoomOutLabel: string;
    fitWidthLabel: string;
    fullscreenLabel: string;
    exitFullscreenLabel: string;
    prevPageLabel: string;
    nextPageLabel: string;
    clickToZoomLabel: string;
    previewErrorFallback: string;
    previewWorksheetBtn: string;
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
    displayNameLabel: string;
    displayNamePlaceholder: string;
    nameRequiredError: string;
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
    manageClassroomsInAdmin: string;
    noChartData: string;
    testLabel: string;
    targetBandLabel: string;
    targetBandPlaceholder: string;
    saveGoal: string;
    goalSaved: string;
    goalGap: string;
    goalReached: string;
    assignedTeacher: string;
    teacherCodeLabel: string;
    averageScore: string;
    currentStreak: string;
    removeAvatarError: string;
    regenerateCodeError: string;
    teacherNotesTitle: string;
    teacherNotesPrivate: string;
    teacherNotesPlaceholder: string;
    addNoteBtn: string;
    addingNote: string;
    noNotesYet: string;
    noteSaved: string;
    noteUpdated: string;
    noteDeleted: string;
    noteError: string;
    editedLabel: string;
    deleteNoteConfirm: string;
    studentMissedWordsSub: string;
    securityTitle: string;
    securitySub: string;
    changePasswordBtn: string;
    currentPasswordLabel: string;
    newPasswordLabel: string;
    confirmPasswordLabel: string;
    signOutOtherDevices: string;
    updatePasswordBtn: string;
    passwordMismatch: string;
    passwordChanged: string;
    passwordChangeError: string;
    errorInvalidName: string;
    errorInvalidInput: string;
    errorUpdateFailed: string;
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
    assignScopeLabel: string;
    scopeClassroom: string;
    scopeGeneralStudents: string;
    scopeDirectStudent: string;
    selectStudentLabel: string;
    noGeneralStudentsOption: string;
    assignNowBtn: string;
    assignSuccess: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    deleteError: string;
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
    newAttemptAction: string;
    explanationOptional: string;
    activeDirectTitle: string;
    activeDirectSub: string;
    assignedBadge: string;
    filterCompleted: string;
    overdueBadge: string;
    saveDraftBtn: string;
    saveAndPublishBtn: string;
    hasSubmissionsWarning: string;
    promptRequiredError: string;
    vietnameseGroupPrefix: string;
    useVietnamesePrefixBtn: string;
    multiChoiceAndHint: string;
    addOptionBtn: string;
    uploadingLabel: string;
    qTypeFileUpload: string;
    removeFileLabel: string;
    closedBadge: string;
    timeLimitShort: string;
    revisionBannerTitle: string;
    submitConfirmTitle: string;
    submitConfirmAllAnswered: string;
    submitConfirmUnanswered: string;
    submitExpiredBtn: string;
    timedGateTitle: string;
    timedGateDesc: string;
    timedGateStartBtn: string;
    timedGateStarting: string;
    timedGateStartError: string;
    timedGateQuestionsLabel: string;
    pointsUnitShort: string;
    pointUnitSingular: string;
    timeLimitMinLabel: string;
    allowLateLabel: string;
    instructionsOptionalLabel: string;
    viewGradingLink: string;
    duplicateError: string;
    previousAttemptsLabel: string;
    attemptShort: string;
    assignError: string;
    saveError: string;
    questionTypeAria: string;
    optionKeyAria: string;
    explanationPh: string;
    wordUnitSingular: string;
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
    manualScoreLabel: string;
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
    attachedFileLabel: string;
    uploadFailed: string;
    saveGradeFailed: string;
    manualScoreRequiredError: string;
    task1ChartAlt: string;
    resetAttemptBtn: string;
    resetAttemptConfirmTitle: string;
    resetAttemptConfirmBody: string;
    resetAttemptError: string;
    maxLabel: string;
    clearOverrideTitle: string;
    clearOverrideBtn: string;
    removeAnnotatedFile: string;
    revisionActionDraft: string;
    revisionActionPublished: string;
    revisionActionRevision: string;
    kindFilterLabel: string;
    scoreThisTaskLabel: string;
    notAttemptedByStudent: string;
    annotationCategoryAria: string;
    annotationSeverityAria: string;
    emptyQueueDesc: string;
    gradedCapNotice: string;
    markBlankBandZero: string;
    blankTaskMarkedBadge: string;
    manualScoreBoundsError: string;
    speakingTranscriptTitle: string;
    generateSpeakingTranscript: string;
    regenerateTranscript: string;
    transcribingAudio: string;
    clickWordToSeekHint: string;
    clickWordToJumpHint: string;
    selectedQuoteLabel: string;
    clearQuote: string;
    fluencyWpm: string;
    wpmUnit: string;
    fluencyWords: string;
    fluencyUniquePct: string;
    fluencyLongPauses: string;
    fluencyFillers: string;
    paceSlow: string;
    paceSteady: string;
    paceFast: string;
    maxPausePrefix: string;
    noFillersDetected: string;
    showTranscript: string;
    hideTranscript: string;
  };
  progress: {
    eyebrow: string;
    title: string;
    subtitle: string;
    generalSubtitle: string;
    bestOverallBand: string;
    completedMockExams: string;
    gradedExercises: string;
    averageScoreLabel: string;
    vocabMasteredLabel: string;
    studyStreakLabel: string;
    recentGradedExercises: string;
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
    tabTuition: string;
    tabAudit: string;
    tuitionTitle: string;
    tuitionSubtitle: string;
    openFullView: string;
    openNewTab: string;
    backToAdmin: string;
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
    sectionNamesCrossLocaleNote: string;
    restoreDefaultLabels: string;
    saveSectionNames: string;
    sidebarPreview: string;
    accessTogglesTitle: string;
    allowSelfReg: string;
    enableJoinNewClasses: string;
    enableVocabToggle: string;
    enablePracticeToggle: string;
    enableNotesToggle: string;
    enableTranscriptionToggle: string;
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
    classRequestsTitle: string;
    classRequestsSub: string;
    noClassRequests: string;
    teacherCodeCol: string;
    regenerateTeacherCode: string;
    editUser: string;
    editUserTitle: string;
    saveUser: string;
    userUpdatedFor: string;
    updateUserFailed: string;
    assignedTeacherField: string;
    noAssignedTeacher: string;
    studentClassroomField: string;
    noClassroomOneOnOne: string;
    enableIeltsOneOnOneLabel: string;
    enableIeltsOneOnOneHint: string;
    ieltsIncludedByClassHint: string;
    classroomTeacherUpdatedMsg: string;
    updateClassroomFailed: string;
    deleteUser: string;
    deleteUserTitle: string;
    deleteUserBodyStudent: string;
    deleteUserBodyStaff: string;
    confirmDeleteUser: string;
    userDeletedMsg: string;
    deleteUserFailed: string;
    searchUsersPlaceholder: string;
    classroomDeletedMsg: string;
    emailSectionTitle: string;
    smtpConfiguredBadge: string;
    smtpNotConfiguredBadge: string;
    emailVerificationModeLabel: string;
    emailVerificationModeHint: string;
    emailVerifyOff: string;
    emailVerifySoft: string;
    emailVerifyStrict: string;
    smtpSenderInfo: string;
    smtpNotConfiguredHint: string;
    testEmailRecipientLabel: string;
    sendTestEmailBtn: string;
    testEmailSentMsg: string;
    testEmailFailed: string;
    emailTemplatesTitle: string;
    emailTemplatesSub: string;
    templateVerifyTab: string;
    templateResetTab: string;
    insertVariableLabel: string;
    emailFieldSubject: string;
    emailFieldTitle: string;
    emailFieldButton: string;
    emailFieldBody: string;
    emailFieldExpiry: string;
    emailFieldFooter: string;
    resetTemplateBtn: string;
    saveEmailTemplatesBtn: string;
    emailPreviewLabel: string;
    driveStorageStatLabel: string;
    driveSectionTitle: string;
    driveSectionSub: string;
    driveConnectedBadge: string;
    drivePausedBadge: string;
    driveNotConnectedBadge: string;
    driveEnvManagedBadge: string;
    driveEnabledLabel: string;
    driveClientIdLabel: string;
    driveClientSecretLabel: string;
    driveClientSecretPlaceholder: string;
    driveClientSecretSavedPlaceholder: string;
    driveVideosFolderLabel: string;
    driveVideosFolderHint: string;
    driveDocumentsFolderLabel: string;
    driveDocumentsFolderHint: string;
    driveThresholdLabel: string;
    driveThresholdHint: string;
    driveMaxSizeLabel: string;
    driveMaxSizeHint: string;
    driveCallbackUrlLabel: string;
    driveCallbackUrlHint: string;
    driveCopyUrl: string;
    driveCopiedUrl: string;
    driveConnectedAccount: string;
    driveSaveBtn: string;
    driveConnectBtn: string;
    driveReconnectBtn: string;
    driveTestBtn: string;
    driveDisconnectBtn: string;
    driveSetupGuideTitle: string;
    driveSetupStep1: string;
    driveSetupStep2: string;
    driveSetupStep3: string;
    driveSetupStep4: string;
    driveSavedMsg: string;
    driveConnectedMsg: string;
    driveDisconnectedMsg: string;
    driveTestSuccessMsg: string;
    driveTestPartialMsg: string;
    driveTestFailed: string;
    driveQuotaLabel: string;
    driveVideosFolderStatus: string;
    driveDocumentsFolderStatus: string;
    driveFolderOk: string;
    driveSaveCredsFirst: string;
    driveDisconnectConfirmTitle: string;
    driveDisconnectConfirmBody: string;
    bandListeningTitle: string;
    bandAcademicReadingTitle: string;
    bandGeneralReadingTitle: string;
    controlsNavGeneral: string;
    controlsNavGeneralSub: string;
    controlsNavStorage: string;
    controlsNavStorageSub: string;
    controlsNavEmail: string;
    controlsNavEmailSub: string;
    controlsNavMaintenance: string;
    controlsNavMaintenanceSub: string;
    controlsAccessCardTitle: string;
    controlsAccessCardSub: string;
    controlsLearningCardTitle: string;
    controlsLearningCardSub: string;
    controlsStorageCardTitle: string;
    controlsStorageCardSub: string;
    controlsEmailPolicySub: string;
    controlsMaintenanceCardTitle: string;
    controlsMaintenanceCardSub: string;
    controlsDangerZoneTitle: string;
    controlsDangerZoneSub: string;
    resetDefaultsConfirmTitle: string;
    resetDefaultsConfirmBody: string;
    unsavedChangesBadge: string;
    saveSectionBtn: string;
    clearNoticeBtn: string;
    maintenanceActiveBadge: string;
    maintenanceInactiveBadge: string;
    featuresActiveSummary: string;
    localLimitSummary: string;
    driveReadySummary: string;
    emailConnectedSummary: string;
    emailNotSetSummary: string;
    storageOpsTitle: string;
    storageOpsSubtitle: string;
    storageLocalUploads: string;
    storageCloudFiles: string;
    storageCaches: string;
    storageDatabase: string;
    storageFilesUnit: string;
    storageTtsLabel: string;
    storagePreviewLabel: string;
    pruneTtsBtn: string;
    prunePreviewBtn: string;
    offloadDriveBtn: string;
    offloadDriveConfirmTitle: string;
    offloadDriveConfirmBody: string;
    pruneCacheConfirmTitle: string;
    pruneCacheConfirmBody: string;
    queueTitle: string;
    queueRuntimeActive: string;
    queueRuntimeIdle: string;
    queueRuntimeReady: string;
    queueWorkersActive: string;
    queueClearFailedBtn: string;
    queueColFile: string;
    queueColStatus: string;
    queueColUpdated: string;
    queueColActions: string;
    queueEmpty: string;
    queueRetryBtn: string;
    queueCancelBtn: string;
    queueStatusQueued: string;
    queueStatusProcessing: string;
    queueStatusReady: string;
    queueStatusFailed: string;
    storageRefreshAria: string;
    storageActionSuccess: string;
    storageLoadError: string;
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
    submittedAttachmentLabel: string;
    adjustedTag: string;
    teacherNotePrefix: string;
    bandPrefix: string;
    noSkillDataYet: string;
    averageBandLabel: string;
    bandTrajectoryEmpty: string;
    trajectorySinglePointHint: string;
    overallLabel: string;
    writingT1Short: string;
    writingT2Short: string;
    waveformScrubberLabel: string;
    jumpToNoteAt: string;
    criterionTaTrFc: string;
    criterionCc: string;
    criterionLexical: string;
    criterionGrammar: string;
    criterionPronunciation: string;
    retryMissedBtn: string;
    retryMissedTitle: string;
    retryMissedSubtitle: string;
    retryCheckBtn: string;
    retryResetBtn: string;
    retryFixedProgress: string;
    retryAllFixedTitle: string;
    retryPrevWrongPrefix: string;
    retryShowAnswer: string;
    listeningAudioReview: string;
  };
  schedule: {
    eyebrow: string;
    title: string;
    subtitleTeacher: string;
    subtitleStudent: string;
    newSessionBtn: string;
    modalSub: string;
    typeOneOnOne: string;
    filterClasses: string;
    oneOnOneDefaultTitle: string;
    studentSessionsTitle: string;
    scheduleOneOnOne: string;
    openFullSchedule: string;
    noSessionsForStudent: string;
    emptyTitle: string;
    emptyDescTeacher: string;
    emptyDescStudent: string;
    lessonSummaryLabel: string;
    lessonSummaryPh: string;
    lessonBundleTitle: string;
    attachResourcesLabel: string;
    addResourceBtn: string;
    resourceTypeMaterial: string;
    resourceTypeVocab: string;
    resourceTypeExercise: string;
    resourceTypeIelts: string;
    selectResourcePlaceholder: string;
    noResourcesAttached: string;
    removeResource: string;
  };
  attendance: {
    modalTitle: string;
    markBtn: string;
    saveBtn: string;
    markAllPresent: string;
    defaultDurationLabel: string;
    durationOverride: string;
    notePlaceholder: string;
    noStudents: string;
    loadError: string;
    saveError: string;
    markedCount: string;
    statusPresent: string;
    statusLate: string;
    statusAbsent: string;
    statusExcused: string;
    statusMakeup: string;
  };
  audience: {
    label: string;
    allStudents: string;
    specificClassroom: string;
    ieltsStudents: string;
    communicationStudents: string;
    specificStudent: string;
    privateOnly: string;
    classroomLabel: string;
    studentLabel: string;
    noClassroomsOption: string;
    noStudentsOption: string;
    selectClassroomError: string;
    selectStudentError: string;
  };
  transcript: {
    panelTitle: string;
    loading: string;
    loadError: string;
    generateBtn: string;
    generatingBtn: string;
    regenerateBtn: string;
    retryBtn: string;
    generateError: string;
    saveError: string;
    emptyEditError: string;
    statusReady: string;
    statusQueued: string;
    statusProcessing: string;
    editedBadge: string;
    processingNotice: string;
    generatingPart: string;
    ieltsGeneratedSuccess: string;
    failedFallback: string;
    emptyHint: string;
    uploadOnlyHint: string;
    uploadSubtitlesBtn: string;
    subtitlesUploaded: string;
    invalidSubtitleFile: string;
    clickLineHint: string;
    clickLineAndWordHint: string;
    searchPlaceholder: string;
    noMatchingLines: string;
    jumpToTimestamp: string;
    doubleClickSaveWord: string;
    saveSelectionTooltip: string;
    wordSaved: string;
    wordAlreadySaved: string;
    saveWordError: string;
    captionsTrackLabel: string;
    loopSentenceBtn: string;
    stopLoopBtn: string;
    loopingBanner: string;
    loopRecordBtn: string;
    loopStopRecordBtn: string;
    loopPlayVoiceBtn: string;
  };
  dictation: {
    eyebrow: string;
    subtitle: string;
    ieltsSubtitle: string;
    practiceBtn: string;
    shortBtn: string;
    backToMaterials: string;
    backToTest: string;
    notReadyTitle: string;
    notReadyTeacherHint: string;
    notReadyStudentDesc: string;
    ieltsNotReadyTeacherDesc: string;
    ieltsUnavailableTitle: string;
    ieltsUnavailableDesc: string;
    sentenceCounter: string;
    completedLabel: string;
    avgAccuracyLabel: string;
    playSentenceBtn: string;
    pauseBtn: string;
    replayBtn: string;
    loopLabel: string;
    shortcutHint: string;
    typeWhatYouHear: string;
    inputPlaceholder: string;
    checkBtn: string;
    hintBtn: string;
    showAnswerBtn: string;
    hideAnswerBtn: string;
    prevBtn: string;
    nextBtn: string;
    finishBtn: string;
    perfectMatch: string;
    matchedSummary: string;
    clickWordToSave: string;
    referenceSentence: string;
    jumpToSentence: string;
    summaryTitle: string;
    summarySubtitle: string;
    reviewSentences: string;
    practiceAgain: string;
    bestScoreBadge: string;
  };
  analytics: {
    questionTypesTitle: string;
    questionTypesSub: string;
    questionTypesEmpty: string;
    dictationHistoryTitle: string;
    dictationHistorySub: string;
    dictationAttemptsUnit: string;
    dictationCompletedTag: string;
    dictationInProgressTag: string;
    dictationTracksPracticed: string;
    dictationAvgBest: string;
    dictationActiveStudents: string;
  };
  notFound: {
    eyebrow: string;
    title: string;
    desc: string;
    goHome: string;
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
      studentSingular: "student",
      loading: "Loading",
      off: "Off",
      errorTitle: "Something went wrong",
      errorDesc: "An unexpected error interrupted this page. Your saved progress is safe.",
      tryAgain: "Try again",
      goDashboard: "Dashboard",
      online: "Online",
      offline: "Offline",
      onlineNow: "online now",
      statusCol: "Status",
      onlineStudentsTitle: "Online Students",
      noStudentsOnline: "No students online right now.",
      mins: "mins",
      previous: "Previous",
      next: "Next",
      reset: "Reset",
      deployedVersionLabel: "Deployed version",
      loadingPageLabel: "Loading page",
      errorRefPrefix: "Ref:",
      copied: "Copied to clipboard",
    },
    roles: {
      ADMIN: "ADMIN",
      TEACHER: "TEACHER",
      STUDENT: "STUDENT",
      generalStudent: "Communication English Student",
      ieltsStudent: "IELTS Student",
      oneOnOne: "1-on-1 Tutoring",
      workspaceAdmin: "Administrator Console",
      workspaceTeacher: "Instructor Workspace",
      workspaceStudent: "Student Learning Hub",
    },
    nav: {
      dashboard: "Dashboard",
      schedule: "Schedule",
      classrooms: "Classrooms",
      exercises: "Exercises",
      grading: "Grading Queue",
      gradingShort: "Grading",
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
      quickSearch: "Quick search",
      quickSearchPlaceholder: "Jump to a student, classroom, deck, or exercise...",
      quickSearchHint: "Type a name or title to jump directly.",
      quickSearchEmpty: "No matching items found.",
      quickSearchError: "Could not load search results. Please try again.",
      quickSearchPlaceholderStudent: "Search decks, exercises, materials...",
      quickJumpHeading: "Quick Jump",
      quickJumpBadge: "Page",
      openMenuLabel: "Open menu",
      closeMenuLabel: "Close menu",
      primaryNavLabel: "Primary navigation",
      mobileNavLabel: "Mobile navigation",
      skipToMain: "Skip to main content",
      unreadNotificationsLabel: "Notifications ({count} unread)",
      toggleColorModeLabel: "Toggle color mode",
      closeModalLabel: "Close dialog",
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
      signInSubtitle: "Sign in to access your English classrooms, exercises, and vocabulary.",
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
      registerSubtitle: "Enter your teacher's code or a classroom code to create your account.",
      fullName: "Full name",
      fullNamePlaceholder: "Alex Morgan",
      inviteCodeLabel: "Teacher or Class Code",
      inviteCodePlaceholder: "e.g., TCH-AB12CD or ENG-70A1",
      inviteCodeHint: "Enter a teacher code for 1-on-1 Communication English, or a class code to join a classroom directly.",
      passwordRule: "At least 8 characters",
      createPasswordPlaceholder: "Create a strong password",
      creatingAccount: "Creating account...",
      alreadyHaveAccount: "Already have an account?",
      forgotPasswordLink: "Forgot password?",
      forgotTitle: "Reset Your Password",
      forgotSubtitle: "Enter your account email and we will send you a reset link.",
      forgotError: "Unable to send reset email. Please try again.",
      smtpUnavailableHelp: "Password recovery by email is not active right now. Please contact your teacher or administrator to reset your password.",
      resetEmailSentTitle: "Check Your Inbox",
      resetEmailSentBody: "If an account matches that email address, we've sent password reset instructions. The link expires in 30 minutes.",
      sendResetLinkBtn: "Send Reset Link",
      resetTitle: "Choose a New Password",
      resetSubtitle: "Enter a new password for your account.",
      resetInvalidError: "This reset link is invalid or has expired.",
      requestNewResetLink: "Request a New Reset Link",
      passwordResetSuccessMsg: "Your password has been updated. You can now sign in.",
      goToVerifyEmail: "Verify your email",
      verifyEmailTitle: "Verify Your Email",
      verifyEmailSubtitle: "Enter the 6-digit verification code sent to your inbox.",
      verifyEmailSentTo: "We sent a verification link and 6-digit code to {email}.",
      verifyingEmail: "Verifying your email address...",
      emailVerifiedTitle: "Email Verified",
      emailVerifiedBody: "Your email address is now confirmed. Redirecting to your workspace...",
      verifyInvalidError: "That verification link or code is invalid or expired.",
      enterSixDigitCode: "Please enter the 6-digit code from your email.",
      verificationCodeLabel: "6-digit verification code",
      verifyEmailBtn: "Verify Email",
      resendVerificationBtn: "Resend Verification Email",
      verificationResentMsg: "A fresh verification email has been sent.",
      resendError: "Unable to resend verification email.",
      verifyBannerText: "Please verify your email ({email}) to keep your account recoverable.",
      enterCodeBtn: "Enter Code",
      resendShort: "Resend",
      resendCooldownShort: "{label} ({sec}s)",
      registrationDisabled:
        "Public student self-registration is currently disabled. Please ask your teacher or administrator to create your account.",
      backToSignIn: "Back to sign in",
      signInFailed: "Sign in failed.",
      networkSignInError: "Network error while signing in.",
      unableCreateAccount: "Unable to create account.",
      networkRegisterError: "Network error while registering.",
      unableCompleteSetup: "Unable to complete setup.",
      networkSetupError: "Network error while creating administrator account.",
      verificationEmailDelayed: "Your account was created, but we couldn't send the verification email right now. Use Resend on the next screen.",
      errors: {
        RATE_LIMITED: "Too many attempts. Please wait a few minutes and try again.",
        INVALID_BODY: "Invalid request data. Please check your input and try again.",
        INVALID_CREDENTIALS: "Invalid email or password.",
        EMAIL_NOT_VERIFIED: "Please verify your email address before signing in.",
        LOGIN_SERVER_ERROR: "Unable to sign in right now. Please try again shortly.",
        SETUP_REQUIRED: "Please complete initial administrator setup first.",
        SELF_REGISTRATION_DISABLED: "Self-registration is currently disabled by your administrator.",
        INVALID_REGISTER_DETAILS: "Please check your registration details and try again.",
        EMAIL_ALREADY_EXISTS: "An account with this email already exists.",
        INVALID_INVITE_CODE: "Invalid teacher code or class code. Please check the code from your teacher.",
        CLASSROOM_JOIN_DISABLED: "Joining this classroom by code is currently disabled.",
        REGISTER_SERVER_ERROR: "Unable to create account right now. Please try again shortly.",
        SMTP_NOT_CONFIGURED: "Email delivery is not active right now. Please contact your teacher or administrator.",
        INVALID_EMAIL: "Please enter a valid email address.",
        FORGOT_SERVER_ERROR: "Unable to process your request right now.",
        INVALID_RESET_DETAILS: "Please enter a valid new password (at least 8 characters).",
        RESET_TOKEN_INVALID: "This password reset link is invalid or has expired. Please request a new one.",
        RESET_TOKEN_USED: "This password reset link has already been used.",
        RESET_SERVER_ERROR: "Unable to reset password right now.",
        SETUP_ALREADY_COMPLETED: "Initial setup has already been completed.",
        INVALID_SETUP_DETAILS: "Please check the administrator account details and try again.",
        SETUP_SERVER_ERROR: "Unable to complete administrator setup right now.",
        VERIFY_INVALID_REQUEST: "Invalid verification request.",
        VERIFY_LINK_INVALID: "This verification link is invalid or has expired.",
        VERIFY_CODE_FORMAT: "Please enter the 6-digit verification code.",
        VERIFY_CODE_INVALID: "Invalid or expired verification code.",
        VERIFY_MISSING_INPUT: "Please provide a verification link or 6-digit code.",
        ACCOUNT_INACTIVE: "This account is currently inactive.",
        VERIFY_CODE_USED: "This verification code has already been used.",
        VERIFY_SERVER_ERROR: "Unable to verify email right now.",
        RESEND_COOLDOWN: "Please wait {seconds}s before requesting another verification email.",
        MAIL_DELIVERY_FAILED: "Unable to send the verification email right now. Please try again shortly.",
        RESEND_SERVER_ERROR: "Unable to send verification email right now.",
      },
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
      exercisesDesc: "Create assignments, exams, and structured practice with detailed feedback.",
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
      returnedFeedback: "Reviewed Work",
      bandTrajectory: "Band Score Trajectory",
      bandTrajectorySub: "Track how your four IELTS skills improve across completed mock exams.",
      recentIeltsReports: "Recent IELTS Reports",
      noIeltsYet: "You haven't taken an IELTS mock test yet. Visit IELTS Practice to begin.",
      upcomingWork: "Upcoming Work",
      joinHint: "Ask your teacher for a classroom join code or scan a QR poster to see assigned work.",
      latestGradedFeedback: "Latest Teacher Feedback",
      noFeedbackYet: "Completed exercises and teacher feedback will appear here.",
      assignedTeacher: "Your Teacher",
      oneOnOneMode: "1-on-1 Communication English",
      pendingClassRequest: "Pending Class Request",
      pendingTeacherApproval: "Waiting for teacher approval",
      pendingAdminApproval: "Waiting for administrator approval",
      noUpcomingWork: "No pending assignments right now. Great job!",
      inactiveStudentsTitle: "Needs Check-in",
      inactiveStudentsSub: "Students with no recorded activity for 5+ days.",
      exerciseUnitSingular: "exercise",
      listeningShortPrefix: "L",
      readingShortPrefix: "R",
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
      joinModalTitle: "Join with Code or QR",
      joinModalSub: "Enter a classroom code to join a class, or a teacher code to connect for 1-on-1 study.",
      joinCodeLabel: "Join code",
      scanQrCode: "Scan QR Code",
      hideQrScanner: "Hide QR Scanner",
      createError: "Unable to create classroom",
      joinError: "Unable to join classroom",
      calendar: "Schedule",
      calendarTitle: "Class Schedule",
      calendarSub: "Manage class sessions, meeting links, and assignment deadlines.",
      overdue: "Overdue",
      thisWeek: "Due This Week",
      upcoming: "Upcoming",
      past: "Earlier",
      noDeadlines: "No scheduled classes or deadlines yet.",
      scheduleSession: "Schedule Class",
      editSession: "Edit Session",
      sessionModalSub: "Add a class session to the calendar with an optional meeting link.",
      sessionTitle: "Session title",
      sessionTitlePh: "e.g., Reading Workshop — Week 3",
      sessionDate: "Date",
      startTime: "Start time",
      endTime: "End time",
      meetingLink: "Meeting link (optional)",
      meetingLinkPh: "https://meet.google.com/... or Zoom link",
      locationLabel: "Room or note (optional)",
      locationPh: "e.g., Room 204 or bring workbook",
      repeatWeekly: "Repeat weekly",
      repeatOnce: "Does not repeat",
      repeatWeeksUnit: "weeks",
      joinMeeting: "Join Meeting",
      linkCopied: "Copied",
      liveNow: "Live now",
      monthView: "Calendar",
      agendaView: "Agenda",
      today: "Today",
      upcomingClasses: "Upcoming Classes",
      noSessionsYet: "No classes scheduled yet.",
      noEventsOnDay: "Nothing scheduled on this day.",
      scheduledClassBadge: "Class",
      deadlineBadge: "Deadline",
      deleteSessionConfirm: "Remove this session?",
      sessionSaved: "Schedule updated.",
      saveSessionError: "Unable to save session.",
      deleteSessionError: "Unable to delete session.",
      invalidSessionTimeError: "End time must be after start time.",
      viewFullSchedule: "Full schedule",
      weekdaysCsv: "Mon,Tue,Wed,Thu,Fri,Sat,Sun",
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
      generalClassLabel: "Communication English",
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
      openDateOptional: "Open date (optional)",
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
      teacherCodeTitle: "Your Teacher Code",
      teacherCodeHint: "Share this code with 1-on-1 or Communication English students so they can register directly under you without joining a classroom.",
      copyCode: "Copy Code",
      copiedCode: "Copied!",
      generalStudentsTitle: "1-on-1 Students",
      generalStudentsSub: "Students registered with your teacher code who are not currently enrolled in a classroom.",
      noGeneralStudents: "No 1-on-1 students yet. Share your teacher code so students can register under you.",
      assignedTeacherLabel: "Assigned Teacher",
      oneOnOneTutoring: "1-on-1 Communication English",
      pendingRequestsTitle: "Pending Join Approvals",
      pendingRequestsSub: "Review student requests to join or switch classrooms.",
      ieltsJoinRequestLabel: "Class Join",
      classSwitchRequestLabel: "Class Switch",
      approveBtn: "Approve",
      rejectBtn: "Decline",
      fromClassLabel: "From",
      toClassLabel: "To",
      myPendingRequestsTitle: "Pending Classroom Requests",
      ieltsJoinPendingNotice: "Your request to join this classroom has been sent to the teacher for approval.",
      switchPendingNotice: "Since you are already in a classroom, your class switch request has been sent to an administrator for approval.",
      singleClassNote: "You can be enrolled in one classroom at a time. Entering a new class code will submit a switch request for administrator approval.",
      requestApprovedMsg: "Request approved.",
      requestRejectedMsg: "Request declined.",
      requestActionFailed: "Could not process request.",
      rosterEyebrow: "Roster",
      rosterTitle: "Enrolled Students",
      rosterSubtitle: "Add learners manually by email or share your classroom join code.",
      backToClassPrefix: "Back to",
      removeStudentError: "Could not remove student. Please try again.",
      bulkEnrollPartialNote: "Enrolled {count} student(s). Some rows were skipped:",
      regenerateCodeError: "Could not regenerate code. Please try again.",
      previousMonth: "Previous month",
      nextMonth: "Next month",
      postAnnouncementError: "Could not post announcement. Please try again.",
      postReplyError: "Could not post reply. Please try again.",
      deleteReplyError: "Could not delete reply. Please try again.",
      archivedToggle: "Archive this classroom (hides from active lists)",
      dangerZoneTitle: "Danger Zone",
      deleteClassroom: "Delete Classroom",
      deleteClassroomSub: "Permanently remove this classroom and all its announcements, schedule sessions, and assigned work.",
      deleteClassroomConfirmTitle: "Delete classroom?",
      deleteClassroomConfirmBody: "Are you sure you want to permanently delete this classroom? All announcements, scheduled sessions, and assignments inside it will be removed. This cannot be undone.",
      deleteClassroomError: "Could not delete classroom. Please try again.",
      removeStudentConfirmTitle: "Remove student from class?",
      removeStudentConfirmBody: "Remove {name} from this classroom? Their account and past submissions will remain intact.",
      removeStudentBtn: "Remove Student",
      pinAnnouncement: "Pin announcement",
      unpinAnnouncement: "Unpin announcement",
      editAnnouncement: "Edit announcement",
      deleteAnnouncement: "Delete announcement",
      updateAnnouncementError: "Could not update announcement. Please try again.",
      deleteAnnouncementError: "Could not delete announcement. Please try again.",
      deleteAnnouncementConfirmTitle: "Delete announcement?",
      deleteAnnouncementConfirmBody: "This announcement and all its replies will be permanently removed.",
      editAssignmentTitle: "Edit Assignment",
      maxAttemptsLabel: "Max attempts",
      updateAssignmentError: "Could not update assignment. Please try again.",
      unassignBtn: "Unassign",
      unassignConfirmTitle: "Remove assignment?",
      unassignConfirmBody: "This removes the assignment and any student submissions attached to it. The original exercise or test in your library stays untouched.",
      unassignError: "Could not remove assignment. Please try again.",
      cancelRequestBtn: "Cancel Request",
      requestCancelledMsg: "Classroom request cancelled.",
      deleteSessionConfirmBody: "This removes the scheduled session and any attendance records attached to it. This cannot be undone.",
      joinGroupPromptTitle: "Joining a group classroom?",
      joinGroupPromptDesc: "You already have a 1-on-1 teacher. If you receive a group class code, you can enter it here anytime.",
      analyticsEyebrow: "Analytics",
      analyticsTitle: "Cohort Performance",
      analyticsSubtitle: "Average IELTS band scores and exercise completion metrics.",
      analyticsGradedMocks: "Graded Mock Exams",
      analyticsMeanBand: "Mean Overall Band",
      analyticsAvgBySkill: "Average Band by Skill",
      analyticsAssignmentCompletion: "Assignment Completion",
      analyticsMostMissedTitle: "Most Missed IELTS Objective Questions",
      analyticsMostMissedSub: "Listening & Reading items sorted lowest accuracy first to guide review sessions.",
      analyticsTrackedItems: "tracked items",
      analyticsMostMissedEmpty: "Objective item-level accuracy will appear once students submit an assigned IELTS mock test.",
      analyticsColItem: "Item",
      analyticsColSkill: "Skill",
      analyticsColType: "Type",
      analyticsColQuestion: "Question",
      analyticsColCorrect: "Correct",
      analyticsColAccuracy: "Accuracy",
      sectionsNavLabel: "Classroom sections",
      noEnrolledStudentsTitle: "No students enrolled yet",
      noAnnouncementsYet: "No announcements posted yet.",
      analyticsItemPrefix: "Q",
      archivedSectionLabel: "Archived Classrooms",
      noAvailableExercises: "No exercises available in your library yet.",
      createExerciseLink: "Create an exercise",
      noAvailableTests: "No IELTS mock tests available in your library yet.",
      createTestLink: "Create an IELTS mock test",
      filterAll: "All",
      filterCommunication: "Communication",
      filterIelts: "IELTS",
      communicationClassBadge: "Communication",
      searchPlaceholder: "Search classes or 1-on-1 students...",
      clearFilters: "Clear filters",
      classroomsSectionTitle: "Classrooms",
      noMatchingClassrooms: "No classrooms match this filter.",
      noMatchingOneOnOne: "No 1-on-1 students match this filter.",
      joinModeClassroom: "Classroom Code",
      joinModeTeacher: "Teacher Code (1-on-1)",
      teacherCodeInputLabel: "Teacher code",
      teacherCodeInputHint: "Ask your teacher for their personal teacher code to connect directly as their 1-on-1 student.",
      connectTeacherBtn: "Connect 1-on-1",
      teacherCodeConnectedNotice: "You are now connected as a 1-on-1 student with {name}.",
      teacherCodeAlreadyConnectedNotice: "You are already connected as a 1-on-1 student with {name}.",
      teacherCodeBlockedByClassNote: "You are already enrolled in a classroom. Ask an administrator if you want to switch to 1-on-1 study.",
      oneOnOneIeltsTutoring: "1-on-1 IELTS",
      joinErrorInvalidCode: "Please enter a valid classroom or teacher code.",
      joinErrorCodeNotFound: "No classroom or teacher found with that code. Check the code and try again.",
      joinErrorAlreadyInClassroom: "You are already enrolled in this classroom.",
      joinErrorAlreadyAssignedOtherTeacher: "You are already connected to another 1-on-1 teacher. Ask your administrator to update your teacher assignment.",
      joinErrorClassroomArchived: "This classroom has been archived and is no longer accepting new students.",
      joinErrorClassroomLocked: "Joining by code is currently locked for this classroom. Ask your teacher for assistance.",
      joinErrorRequestAlreadyPending: "You already have a pending request for this classroom.",
      joinErrorFailed: "Could not complete your join request. Please try again.",
      joinErrorRateLimited: "Too many join attempts. Please wait a moment and try again.",
      joinStudentOnlyNotice: "Only student accounts can join using a classroom or teacher code.",
      titleMinLengthError: "Classroom title must be at least 3 characters.",
    },
    vocab: {
      eyebrow: "Smart Review · Pronunciation",
      title: "Vocabulary",
      subtitle:
        "Build lasting vocabulary with flashcards, quizzes, matching games, and listening practice.",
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
      learningRateTitle: "Learning Rate",
      past30Days: "Past 30 days",
      past7Days: "Past 7 days",
      past3Days: "Past 3 days",
      perDayUnit: "/day",
      activeDaysUnit: "active",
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
      exampleTranslation: "Vietnamese example",
      exampleTranslationPh: "Optional Vietnamese translation of the example",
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
      slowAudio: "Slow",
      loadingAudio: "Loading...",
      playingAudio: "Playing",
      listenSlow: "Listen slowly",
      listenExample: "Listen to example",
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
      typeExampleMode: "Type Example",
      examplePromptLabel: "Example Sentence",
      typeExamplePlaceholder: "Type the example sentence...",
      practiceTypeExample: "Type example",
      hideTypeExample: "Hide",
      exampleAccuracyLabel: "Example accuracy",
      exampleHintBtn: "Hint",
      listenExampleHint: "Listen to the example or use the cue above, then type the full sentence.",
      multipleChoice: "Multiple Choice",
      termLabel: "Term",
      definitionLabel: "Definition",
      correctLabel: "correct",
      correctBang: "Correct!",
      incorrectBang: "Incorrect",
      matchCorrectFeedback: "Matched!",
      matchWrongFeedback: "Not a match — try again",
      exampleHiddenNotice: "English example hidden — listen or use the translation to type it.",
      inlineExampleNeedsWork: "Not quite — check the highlighted words below",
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
      shortcutHint: "Space: flip · A: audio · S: slow · 1–4: rate",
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
      importModalSubtitle: "Choose your separators and columns, then paste or upload your word list.",
      step1Title: "Choose your separators",
      step1Desc: "Pick the symbol between columns (Tab, Comma, |, or custom) and between cards.",
      step2Title: "Add or reorder columns",
      step2Desc: "Add Example or Vietnamese example columns as needed and arrange them to match your text.",
      step3Title: "Paste, preview, and import",
      step3Desc: "Check the live preview on the right, then click Import to add your flashcards.",
      copyPaste: "Copy / Paste",
      trySample: "Try sample",
      file: "File",
      newDeckTitle: "New Deck Title",
      betweenTermDef: "Between term and definition",
      betweenColumns: "Between columns",
      columnOrderLabel: "Columns",
      addColumnLabel: "Add column",
      moreColumns: "More",
      detectedFormatPrefix: "Detected",
      columnsUnit: "columns",
      applyBtn: "Apply",
      skipDuplicates: "Skip duplicates",
      alreadyInDeck: "In deck",
      duplicateBadge: "Duplicate",
      restoreSkipped: "Restore",
      linesSkipped: "lines skipped",
      previewTruncatedNote: "Showing first {shown} of {total} cards in preview.",
      excludeCard: "Exclude card",
      selectCards: "Select",
      doneSelecting: "Done",
      selectAll: "Select all",
      deselectAll: "Deselect all",
      selectedCount: "selected",
      copyToDeck: "Copy to deck",
      moveToDeck: "Move to deck",
      deleteSelected: "Delete",
      confirmBulkDelete: "Delete selected cards? Their review progress will be removed.",
      chooseTargetDeck: "Destination deck",
      noOtherDecks: "Create another deck first to copy or move cards.",
      bulkCopiedMsg: "Copied to destination deck.",
      bulkMovedMsg: "Moved to destination deck.",
      bulkDeletedMsg: "Deleted selected cards.",
      betweenTermExample: "Between term and example",
      exampleSepNone: "None / 3rd column",
      pipeSep: "Pipe (|)",
      autoDetectPosToggle: "Read (...) after term as part of speech",
      importGuideToggle: "Import guide",
      importFormatLabel: "Expected format",
      includeExampleToggle: "Example",
      includeExampleViToggle: "Vietnamese example",
      exampleViDivider: "Between English & Vietnamese example",
      customSepPlaceholder: "Custom",
      previewEmptyTitle: "Live preview",
      previewEmptyDesc: "Paste or type cards on the left to preview how each flashcard will look.",
      autoPosHint: "Typing \"wood (noun)\" automatically fills Part of Speech.",
      frontSide: "Front",
      collocationsLabel: "Collocations",
      backSide: "Back",
      exampleLabel: "Example",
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
      createDeckModalSub: "Add cards manually or import your word list in bulk.",
      deckTitle: "Deck title",
      topicTag: "Topic tag",
      level: "Level",
      description: "Description",
      visibility: "Visibility",
      classroom: "Classroom",
      shareWithClassroom: "Share with Classroom",
      privateDeck: "Private",
      generalStudentsVisibility: "Communication students",
      generalStudentsBadge: "Communication",
      directStudentVisibility: "Specific student",
      personalDeckBadge: "Personal",
      shuffle: "Shuffle",
      noCardsYet: "No flashcards in this deck yet.",
      modeShadowing: "Shadowing",
      modeShadowingDesc: "Listen, record your voice, and compare side by side.",
      shadowingWord: "Word",
      shadowingExample: "Example Sentence",
      shadowingStepListen: "Listen to model",
      shadowingStepRecord: "Record yourself",
      shadowingStepCompare: "Compare playback",
      shadowingRecord: "Record",
      shadowingReRecord: "Record Again",
      shadowingStop: "Stop",
      shadowingMyVoice: "My Voice",
      shadowingCompareBoth: "Model → Mine",
      shadowingCheckBtn: "Check Pronunciation",
      shadowingChecking: "Checking...",
      shadowingHeardPrefix: "Recognized",
      shadowingCheckUnavailable: "Pronunciation checking is currently unavailable.",
      shadowingCheckFailed: "Could not evaluate pronunciation. Please try again.",
      shadowingNoSpeechDetected: "No clear speech detected — try speaking closer to your microphone.",
      shadowingMicUnsupported: "Voice recording is not supported in this browser.",
      shadowingMicDenied: "Microphone access was denied. Please enable it in your browser settings.",
      modeAudioLoop: "Audio Loop",
      modeAudioLoopDesc: "Hands-free listening loop for reviewing on the go.",
      audioLoopPlay: "Play Loop",
      audioLoopPause: "Pause",
      audioLoopRepeat: "Repeat",
      audioLoopPauseLabel: "Recall pause",
      audioLoopIncludeExample: "Read example sentence",
      audioLoopReady: "Ready to play",
      audioLoopSpeakingTerm: "Speaking term...",
      audioLoopRecallPause: "Pause to recall...",
      audioLoopSpeakingExample: "Speaking example...",
      weeklyGoalTitle: "Weekly Study Goal",
      weeklyGoalDone: "Goal met!",
      weeklyGoalSaveError: "Could not save your weekly goal. Please try again.",
      editGoal: "Edit goal",
      weeklyReviewsLabel: "Reviews (7d)",
      weeklyDaysLabel: "Study days (7d)",
      weeklyReviewsTarget: "Reviews / week",
      weeklyDaysTarget: "Days / week",
      noDecksFound: "No vocabulary decks found",
      noDecksDesc:
        "Create your first deck or import flashcards to begin studying.",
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
      printAndExport: "Print & Export",
      startLearningBtn: "Start Learning",
      otherStudyModes: "More Study Modes",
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
      deleteCardConfirmTitle: "Delete flashcard?",
      deleteCardConfirmBody: "This removes the flashcard and its review history from this deck.",
      confirmDeleteDeck: "Yes, Delete Deck",
      deckSaved: "Deck settings saved.",
      defaultDeckDesc: "Curated vocabulary flashcard set.",
      selectClassroomError: "Please choose a classroom to share this deck with.",
      deckSettingsSaveError: "Unable to save deck settings.",
      deckDeleteError: "Unable to delete deck.",
      reviewSaveFailed: "Could not save your review. Please try again.",
      undoFailed: "Could not undo your last review. Please try again.",
      sectionDisabledTitle: "{section} is currently unavailable",
      sectionDisabledBody: "Your administrator has temporarily turned off Vocabulary.",
      returnToDashboard: "Return to Dashboard →",
      printableFlashcardsTitle: "Printable Flashcards",
      printableFlashcardsHint: "Print or save as PDF, then fold along the center line or cut each dashed row.",
      paperPreviewBadge: "Paper Preview",
      backToDeck: "Back to Deck",
      importedFlashcardsMsg: "Imported {count} flashcard(s)!",
      cardSaveError: "Could not save flashcard. Please try again.",
      cardDeleteError: "Could not delete flashcard. Please try again.",
      createDeckError: "Unable to create deck.",
      selectCardAria: "Select",
      importFailedError: "Import failed.",
      importNetworkError: "Network error while importing flashcards.",
      newDeckTitlePh: "e.g. Academic Word List — Week 3",
      moveColumnLeft: "Move {col} left",
      moveColumnRight: "Move {col} right",
      removeColumnAria: "Remove {col}",
      noMatchingCardsError: "No matching cards found.",
      allCaughtUpTitle: "All caught up!",
      allCaughtUpDueDesc: "You have no cards due for review right now. Come back later or browse your decks to practice more.",
      noHardWordsTitle: "No tricky words yet",
      noHardWordsDesc: "Great job! You haven't missed any cards in this deck yet.",
      browseDecksBtn: "Browse Decks",
      studyFullDeckBtn: "Study Full Deck",
      termPlaceholder: "e.g., ubiquitous (adj)",
      posPlaceholder: "e.g., noun, verb, adj",
      ipaUkLabel: "IPA (UK)",
      ipaUsLabel: "IPA (US)",
      definitionPlaceholder: "Present, appearing, or found everywhere.",
      examplePlaceholder: "Smartphones are ubiquitous in classrooms.",
      scoreSaveFailed: "Could not save your score. Please try again.",
      fileReadError: "Could not read that file. Please try again.",
    },
    ielts: {
      eyebrow: "Computer-Delivered IELTS Practice",
      title: "IELTS Practice",
      subtitle:
        "Full or single-skill Academic and General Training mock tests with official IELTS band scoring, Exam Mode, and flexible Practice Mode.",
      createMockTest: "Create Mock Test",
      openTestLobby: "Open Test Lobby",
      attemptHistory: "Your Attempt History",
      editTestAudio: "Edit Test & Audio",
      minsUnit: "mins",
      skillUnitSingular: "skill",
      skillsUnit: "skills",
      singleSkillBadge: "Single Skill",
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
      soundCheckTitle: "2. Sound Check",
      micCheckTitle: "2. Microphone Check",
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
      playAudio: "Play audio",
      pauseAudio: "Pause audio",
      rewind5s: "Back 5 seconds",
      forward5s: "Forward 5 seconds",
      muteAudio: "Mute",
      unmuteAudio: "Unmute",
      seekAudioLabel: "Audio progress",
      writingChecklist: "Pre-Submit Checklist",
      checkAnsweredParts: "Addressed all parts of the prompt",
      checkParagraphs: "Organized ideas into clear paragraphs",
      checkSpelling: "Checked grammar and spelling",
      targetWords: "target words",
      ieltsLockedTitle: "Section Unavailable",
      ieltsLockedBody: "This section is only available for enrolled classes with this track enabled. Check your assigned exercises and vocabulary in the meantime.",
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
      importMockTestBtn: "Import Test",
      exportTestBtn: "Export",
      importModalTitle: "Import IELTS Mock Test",
      importModalSubtitle: "Paste structured plain text or JSON, or copy our prompt to convert a PDF or document in seconds.",
      importTabPlainText: "Plain Text",
      copyAiPrompt: "Copy AI prompt",
      aiPromptCopied: "Prompt copied",
      trySampleBtn: "Try sample",
      uploadFileBtn: "Upload file",
      plainTextHint: "Use # Listening / # Reading / # Writing / # Speaking, ## Passage or Part, numbered questions, and an Answers: block.",
      jsonImportHint: "Paste a full test or single section. Click Copy AI prompt to convert any raw test document automatically.",
      mergeSkillsOption: "Merge skills",
      replaceAllOption: "Replace all",
      importPreviewTitle: "Test preview",
      importPreviewEmptyTitle: "Live structure preview",
      importPreviewEmptyDesc: "Paste your test on the left or try a sample to preview every section, passage, and question count.",
      nothingPastedYet: "Nothing pasted yet",
      answersMatchedLabel: "with answers",
      importParseError: "Could not detect valid questions.",
      importingTestBtn: "Importing...",
      importAndOpenBtn: "Import & Open Editor",
      loadIntoBuilderBtn: "Load into Builder",
      importedIntoBuilderMsg: "Imported into builder — review, attach audio or images, then publish",
      bulkPasteQuestionsBtn: "Bulk paste",
      bulkPasteModalTitle: "Bulk Paste Questions & Answer Key",
      bulkDefaultTypeLabel: "Question type",
      bulkQuestionsLabel: "Questions (numbered or one per line)",
      bulkAnswerKeyLabel: "Answer key (optional)",
      bulkPasteHint: "Paste numbered questions and an optional answer key.",
      replaceGroupBtn: "Replace group",
      appendQuestionsBtn: "Append questions",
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
      markHighlight: "Highlight",
      markNote: "Note",
      markBookmark: "Bookmark",
      markAddVocab: "+ Vocab",
      markSaveNote: "Save Note",
      markNotePlaceholder: "Write your note for this text...",
      markEditTitle: "Edit Mark",
      markMultiTitle: "{count} marks on selection",
      markEditNotePlaceholder: "Add or edit note...",
      markEditNoteBtn: "Edit Note",
      markRemoveBookmark: "Remove bookmark",
      markAddBookmark: "Bookmark this text",
      markRemove: "Remove mark",
      drawerBookmarks: "Bookmarks",
      drawerNotes: "Notes",
      drawerPad: "Pad",
      drawerScratchpadPh: "Jot down keywords, Listening numbers, or essay outlines here (saved locally)...",
      drawerBookmarksEmpty: "Select any text inside a Reading passage or Writing prompt and choose Bookmark to pin it here for quick jump-back.",
      drawerNotesEmpty: "Select text in a passage to highlight it or attach a note.",
      drawerJump: "Jump",
      drawerGo: "Go",
      drawerClose: "Close panel",
      recPrep: "Prep",
      recRecording: "Recording",
      recPaused: "Paused",
      recUploading: "Uploading audio...",
      recSaved: "Saved",
      recPrepHint: "{sec}s prep",
      recResponseLimit: "Up to {sec}s response",
      recStartCueCard: "Start Cue Card ({sec}s prep)",
      recRerecord: "Re-record",
      recRecordNow: "Record Now",
      recSkipPrep: "Skip Prep & Speak",
      recResume: "Resume",
      recPause: "Pause",
      recStopSave: "Stop & Save",
      recUploadAudio: "Upload Audio",
      recPreview: "Preview",
      recRecordedFallback: "Recorded response",
      recMicDenied: "Microphone access is unavailable. Use Upload Audio instead.",
      recUploadFailed: "Could not upload audio. Please try again.",
      recTooShort: "Recording was too short. Please speak for a moment before stopping.",
      passageUnit: "Passage",
      taskUnit: "Task",
      partUnit: "Part",
      questionUnit: "Question",
      selectToMarkHint: "Select text to highlight, note, or bookmark",
      recommendedTimePrefix: "Recommended time",
      paragraphsUnit: "paragraphs",
      charsUnit: "chars",
      bookmarksNotesTooltip: "Bookmarks, Notes & Scratchpad",
      saveProgressTooltip: "Save progress now",
      resizePanesTooltip: "Drag to resize panes (double-click to reset)",
      examBadge: "Exam",
      practiceBadge: "Practice",
      lockedSectionSuffix: "locked",
      audioVolumeLabel: "Audio volume",
      toggleContrastLabel: "Toggle contrast",
      notOpenYet: "This test assignment is not open yet.",
      deadlinePassed: "The deadline for this test assignment has passed.",
      noModesEnabled: "No test mode is currently enabled for this assignment.",
      unableToStart: "Unable to start test. Please try again.",
      titleRequiredError: "Please enter a test title.",
      saveTestFailed: "Could not save this test. Please try again.",
      deleteTestTitle: "Delete Mock Test?",
      deleteTestBody: "This permanently deletes this mock test, its assignments, and all associated student attempts.",
      testFormatLabel: "Test Format & Included Skills",
      testFormatHint: "Create a full 4-skill mock test, a single-skill mock test, or any custom combination.",
      presetFullTest: "Full 4-Skill Test",
      presetSingleSkill: "{skill} Only",
      listeningAudioModeLabel: "Listening Audio Mode",
      audioModeSingle: "One Audio (Whole Test)",
      audioModePerSection: "Audio per Section",
      audioModeSingleHint: "Upload one continuous audio file shared across the entire Listening test.",
      audioModePerSectionHint: "Upload a separate audio file on each Listening section below.",
      uploadSectionAudioLabel: "Upload Section Audio",
      removeAudioLabel: "Remove audio",
      sectionsWithAudioUnit: "sections with audio",
      playSectionAudio: "Play Section Audio",
      assignNeedOneModeError: "Enable at least one mode (Exam or Practice).",
      assignModesLabel: "Allowed Modes",
      assignMaxAttemptsLabel: "Max Attempts",
      assignShowAnswerKeyLabel: "Show answer key after submission",
      duplicateTestBtn: "Duplicate",
      duplicateTestError: "Could not duplicate this mock test. Please try again.",
      filterFullTests: "Full Tests",
      inProgressBannerTitle: "In-progress mock test",
      continueAttemptBtn: "Resume",
      searchTestsPh: "Search mock tests by title...",
      allModulesOption: "All Modules",
      statusFilterLabel: "Status",
      allStatusesOption: "All Statuses",
      publishedBadge: "Published",
      draftBadge: "Draft",
      noMatchingTests: "No mock tests match your current filters.",
      clearFiltersBtn: "Clear filters",
      bestBandLabel: "Best",
      latestBandLabel: "Latest",
      attemptsLeftLabel: "{n} left",
      noAttemptsLeftLabel: "No attempts left",
      unsavedChangesBadge: "Unsaved changes",
      textSizeLabel: "Text size",
      moreActionsLabel: "More actions",
      saveDraftBtn: "Save Draft",
      autoNumberBtn: "Auto-number",
      consolidatePartsBtn: "Consolidate Parts",
      mergeWithPrevBtn: "Merge into previous group",
      mergeWithPrevShort: "Merge up",
      moveUpLabel: "Move up",
      moveDownLabel: "Move down",
      minWordsLabel: "Min words",
      recommendedMinsLabel: "Recommended mins",
      prepSecLabel: "Prep time (s)",
      talkSecLabel: "Talk time (s)",
      explanationPh: "Optional answer explanation shown during review...",
      explanationLabel: "Explanation",
      saveAndExitBtn: "Save & Exit",
      saveAndExitTooltip: "Save progress and return to the test lobby",
      sectionTimeUpMsg: "Suggested time for {skill} has ended.",
      moveToSkillBtn: "Go to {skill}",
      diagramMapTab: "Diagram / Map",
      listeningNotesTab: "Notes / Form",
      listeningNotesPromptLabel: "Listening Notes / Form / Context (shown to students)",
      prevPartBtn: "Prev",
      nextPartBtn: "Next",
      compactViewBtn: "Compact View",
      detailedViewBtn: "Detailed View",
      practiceAgainBtn: "Practice Again",
      deleteTestError: "Could not delete this mock test. Please try again.",
      uploadFailed: "Upload failed. Please try again.",
      audioLoadError: "Unable to play this audio file. Please check your connection or try again.",
      micPermissionDenied: "Microphone access was denied. Please check your browser permissions.",
      groupInstructionsLabel: "Group Instructions",
      groupInstructionsPh: "e.g., Choose the correct letter, A, B, or C.",
      optionsLabel: "Answer Options",
      addOptionBtn: "Add Option",
      optionLabelPh: "Option text",
      maxWordsLabel: "Max words",
      objectiveReviewTitle: "Listening & Reading Answer Review",
      youPrefix: "You",
      keyPrefix: "Key",
      adjustedShort: "adj",
      resumeExam: "Resume Exam",
      resumePractice: "Resume Practice",
      optionsValidationError: "Choice and matching questions require at least 2 filled options with unique keys.",
      qTypeSingleChoice: "Single Choice",
      qTypeMultipleChoice: "Multiple Choice",
      qTypeTfng: "True / False / Not Given",
      qTypeYnng: "Yes / No / Not Given",
      qTypeMatchingHeadings: "Matching Headings",
      qTypeMatchingInfo: "Matching Information",
      qTypeFillBlank: "Fill in the Blank",
      qTypeShortAnswer: "Short Answer",
      qTypeSentenceCompletion: "Sentence Completion",
      qTypeSummaryCompletion: "Summary Completion",
      qTypeTableCompletion: "Table Completion",
      qTypeDiagramLabel: "Diagram Labeling",
      qTypeFreeWriting: "Essay Writing",
      qTypeSpeakingAudio: "Speaking Audio",
      backToLibrary: "Back to IELTS Practice",
      attemptsExhaustedMsg: "You have used all allowed attempts for this assignment.",
      examModeNoListeningDesc: "Timed simulation matching the official test structure.",
      practiceModeNoListeningDesc: "Relaxed practice with instant answer key review upon submission.",
      otherPartPlayingHint: "Wait for the current part's audio to finish before playing another part.",
      speakingStillRecordingWarning: "A speaking recording is still active or uploading. Please stop and wait for it to finish before submitting.",
      titleMinLengthError: "Test title must be at least 3 characters.",
      copyFailedError: "Could not copy to clipboard.",
      noMatchingItemsFilter: "No questions match this filter.",
      alreadyAssignedToLabel: "Already assigned to",
      multipleInProgressMsg: "active attempts in progress",
      openLobbyToResume: "Choose Attempt",
      stepSetupTitle: "Test Details & Skills",
      stepContentTitle: "Sections & Questions",
      editDetailsBtn: "Edit details",
      hideDetailsBtn: "Hide details",
      selectAllSkillsBtn: "Select all 4 skills",
      onlyThisSkillBtn: "Only",
      transcriptToggleLabel: "Listening Transcript (optional)",
      transcriptAddedBadge: "Added",
      transcriptAudioSelectLabel: "Select audio file for transcript",
      transcriptPlainTextOption: "Plain text transcript",
      transcriptAllCombinedOption: "Plain text (all parts)",
      generateAllTranscriptsBtn: "Generate All",
      duplicateQuestionLabel: "Duplicate question",
      collapsePartLabel: "Collapse section",
      expandPartLabel: "Expand section",
      questionPromptLabel: "Question prompt",
      acceptedAnswersLabel: "Accepted answers",
      uploadingFileLabel: "Uploading...",
      writingPromptLabel: "Writing Task Prompt",
      speakingCueCardLabel: "Speaking Cue Card / Prompt",
      readingPassageLabel: "Reading Passage",
      itemUnitSingular: "item",
      minUnitSingular: "min",
      questionTypeAriaLabel: "Question {n} type",
      noMatchingTestsDesc: "Try adjusting your search keywords or clearing active filters.",
      loadingExam: "Loading IELTS test...",
      examErrorDesc: "An unexpected error interrupted the test screen. Your saved answers are safe.",
      backToIelts: "Back to IELTS",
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
      allStudents: "All students",
      specificClassroom: "Specific class",
      generalStudentsVisibility: "Communication students",
      sharedWithGeneral: "Communication students",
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
      preview: "View",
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
      uploadFailed: "Could not upload material. Please try again.",
      networkUploadError: "Network error during upload. Please try again.",
      deleteError: "Could not delete material. Please try again.",
      updateError: "Could not update material. Please try again.",
      shareError: "Could not share material to classroom. Please try again.",
      optimizeMediaLabel: "Optimize media before upload",
      optimizeMediaHint: "Automatically shrinks photos and videos for faster uploads and smoother playback.",
      optimizingMedia: "Optimizing media...",
      uploadSuccessOptimized: "Material uploaded (optimized from {from} to {to}).",
      uploadCancelled: "Upload cancelled.",
      cancelUpload: "Cancel upload",
      preparingPreview: "Loading document...",
      pageOfLabel: "Page {page} of {total}",
      singlePageMode: "Slide view",
      scrollAllMode: "Scroll view",
      zoomInLabel: "Zoom in",
      zoomOutLabel: "Zoom out",
      fitWidthLabel: "Fit width",
      fullscreenLabel: "Fullscreen",
      exitFullscreenLabel: "Exit fullscreen",
      prevPageLabel: "Previous page",
      nextPageLabel: "Next page",
      clickToZoomLabel: "Click to zoom",
      previewErrorFallback: "Inline preview is unavailable right now. Download the file to view it.",
      previewWorksheetBtn: "Preview Worksheet",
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
      displayNameLabel: "Display name",
      displayNamePlaceholder: "Enter your full name",
      nameRequiredError: "Name must be between 2 and 80 characters.",
      bioLabel: "About me",
      bioPlaceholder: "Share a short bio or your English learning goals...",
      bioPlaceholderStaff: "Share a short teaching bio, specialties, or office hours...",
      noBioYet: "No bio added yet.",
      saveBio: "Save profile",
      bioSaved: "Profile updated!",
      joinedOn: "Joined",
      enrolledIn: "Classrooms",
      overallProgress: "Overall Progress",
      bestOverallBand: "Best Overall Band",
      mockExams: "Completed Mock Exams",
      vocabMastered: "Words Mastered",
      gradedExercises: "Completed Exercises",
      bandTrajectory: "Band Score Trajectory",
      skillBalance: "Average Skill Balance",
      vocabActivity: "Vocabulary Activity",
      recentExams: "Mock Exam History",
      noExamsYet: "No mock exams taken yet.",
      recentExercises: "Completed Exercises",
      noExercisesYet: "No completed exercises yet.",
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
      manageClassroomsInAdmin: "Manage all classrooms in Admin Console",
      noChartData: "Complete an IELTS mock test to see progress charts.",
      testLabel: "Test",
      targetBandLabel: "Target Band Goal",
      targetBandPlaceholder: "Select target band",
      saveGoal: "Save goal",
      goalSaved: "Target band updated!",
      goalGap: "{gap} to go",
      goalReached: "Goal reached!",
      assignedTeacher: "Assigned Teacher",
      teacherCodeLabel: "Teacher Code",
      averageScore: "Average Score",
      currentStreak: "Study Streak",
      removeAvatarError: "Could not remove profile photo. Please try again.",
      regenerateCodeError: "Could not regenerate teacher code. Please try again.",
      teacherNotesTitle: "Teacher Notes",
      teacherNotesPrivate: "Visible to teachers only",
      teacherNotesPlaceholder: "Write a private note about this student's progress, strengths, or areas to focus on...",
      addNoteBtn: "Add Note",
      addingNote: "Saving...",
      noNotesYet: "No teacher notes yet. Add a private observation to track this student's progress.",
      noteSaved: "Note added.",
      noteUpdated: "Note updated.",
      noteDeleted: "Note deleted.",
      noteError: "Could not save note. Please try again.",
      editedLabel: "edited",
      deleteNoteConfirm: "Delete this note?",
      studentMissedWordsSub: "Words missed most often across vocabulary reviews.",
      securityTitle: "Account Security",
      securitySub: "Update your password to keep your account secure.",
      changePasswordBtn: "Change Password",
      currentPasswordLabel: "Current password",
      newPasswordLabel: "New password",
      confirmPasswordLabel: "Confirm new password",
      signOutOtherDevices: "Sign out of all other devices",
      updatePasswordBtn: "Update Password",
      passwordMismatch: "New passwords do not match.",
      passwordChanged: "Password updated successfully!",
      passwordChangeError: "Could not update password. Please try again.",
      errorInvalidName: "Please enter a valid display name (at least 2 characters).",
      errorInvalidInput: "Please check your profile details and try again.",
      errorUpdateFailed: "Could not save your profile changes. Please try again.",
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
      assignModalTitle: "Assign Exercise",
      assignScopeLabel: "Assign to",
      scopeClassroom: "Specific class",
      scopeGeneralStudents: "Communication students",
      scopeDirectStudent: "Specific student",
      selectStudentLabel: "Student",
      noGeneralStudentsOption: "No Communication students available yet",
      assignNowBtn: "Assign Exercise",
      assignSuccess: "Exercise assigned!",
      deleteConfirmTitle: "Delete Exercise?",
      deleteConfirmBody: "This permanently deletes this exercise, its assignments, and student submissions.",
      deleteError: "Could not delete this exercise. Please try again.",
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
      studentSubtitle: "All coursework, quizzes, and exams assigned by your teacher or classroom.",
      studentEmptyTitle: "No assignments or exams yet",
      studentEmptyDesc: "When your teacher assigns work for you or your classroom, it will appear here.",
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
      acceptedAnswersPh: "e.g. A or analyse|analyze",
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
      newAttemptAction: "New Attempt",
      explanationOptional: "Explanation (optional)",
      activeDirectTitle: "Active 1-on-1 Assignments",
      activeDirectSub: "Assignments sent to your Communication English students or individual learners.",
      assignedBadge: "Assigned",
      filterCompleted: "Completed",
      overdueBadge: "Overdue",
      saveDraftBtn: "Save Draft",
      saveAndPublishBtn: "Save & Publish",
      hasSubmissionsWarning: "Students have already submitted work for this exercise. Editing prompts or deleting questions may affect existing review records.",
      promptRequiredError: "Every question must have a prompt.",
      vietnameseGroupPrefix: "Phần",
      useVietnamesePrefixBtn: "Use \"Phần {n}\"",
      multiChoiceAndHint: "Separate required keys with | (all listed keys must be selected, e.g. A|C).",
      addOptionBtn: "Add option",
      uploadingLabel: "Uploading...",
      qTypeFileUpload: "File Upload",
      removeFileLabel: "Remove file",
      closedBadge: "Closed",
      timeLimitShort: "Time limit",
      revisionBannerTitle: "Revision requested by your teacher",
      submitConfirmTitle: "Submit assignment?",
      submitConfirmAllAnswered: "You have answered all questions. Ready to submit?",
      submitConfirmUnanswered: "Some questions are still unanswered. Are you sure you want to submit?",
      submitExpiredBtn: "Submit recorded answers",
      timedGateTitle: "Ready to start this timed exercise?",
      timedGateDesc: "Once you start, the countdown timer begins and continues running until you submit or time runs out. Make sure you are ready before continuing.",
      timedGateStartBtn: "Start Timed Exercise",
      timedGateStarting: "Starting...",
      timedGateStartError: "Unable to start this exercise right now. Please try again.",
      timedGateQuestionsLabel: "Questions",
      pointsUnitShort: "pts",
      pointUnitSingular: "pt",
      timeLimitMinLabel: "Time limit (min, optional)",
      allowLateLabel: "Allow late submissions",
      instructionsOptionalLabel: "Assignment instructions (optional)",
      viewGradingLink: "Grade",
      duplicateError: "Unable to duplicate exercise. Please try again.",
      previousAttemptsLabel: "Previous attempts",
      attemptShort: "Attempt",
      assignError: "Unable to assign exercise. Please try again.",
      saveError: "Failed to save exercise. Please try again.",
      questionTypeAria: "Question {num} type",
      optionKeyAria: "Option {num} key",
      explanationPh: "Explanation shown after grading (optional)",
      wordUnitSingular: "word",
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
      manualScoreLabel: "Manual Score",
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
      attachedFileLabel: "Student Attachment",
      uploadFailed: "Upload failed",
      saveGradeFailed: "Failed to save grade",
      manualScoreRequiredError: "Enter a manual score or rubric before publishing.",
      task1ChartAlt: "Task 1 reference chart",
      resetAttemptBtn: "Reset Attempt",
      resetAttemptConfirmTitle: "Reset this attempt?",
      resetAttemptConfirmBody: "This permanently deletes this attempt or submission so the student can start fresh. This cannot be undone.",
      resetAttemptError: "Could not reset attempt. Please try again.",
      maxLabel: "Max",
      clearOverrideTitle: "Clear manual override",
      clearOverrideBtn: "Reset",
      removeAnnotatedFile: "Remove attached file",
      revisionActionDraft: "Draft saved",
      revisionActionPublished: "Grade published",
      revisionActionRevision: "Revision requested",
      kindFilterLabel: "Filter by type",
      scoreThisTaskLabel: "Include in band score",
      notAttemptedByStudent: "No response submitted — excluded from band unless enabled.",
      annotationCategoryAria: "Feedback category",
      annotationSeverityAria: "Feedback severity",
      emptyQueueDesc: "No submissions match the current filter. New student work will appear here automatically.",
      gradedCapNotice: "Showing the latest {shown} of {total} graded items.",
      markBlankBandZero: "Mark blank (Band 0)",
      blankTaskMarkedBadge: "Marked blank (Band 0)",
      manualScoreBoundsError: "Manual score must be between 0 and {max}.",
      speakingTranscriptTitle: "Speaking Transcript",
      generateSpeakingTranscript: "Generate Transcript",
      regenerateTranscript: "Regenerate transcript",
      transcribingAudio: "Transcribing recording...",
      clickWordToSeekHint: "Click any word to jump playback and quote it in a timestamped note.",
      clickWordToJumpHint: "Click any word to jump to that moment in your recording.",
      selectedQuoteLabel: "Quoting",
      clearQuote: "Clear quote",
      fluencyWpm: "Speaking pace",
      wpmUnit: "wpm",
      fluencyWords: "Words spoken",
      fluencyUniquePct: "unique",
      fluencyLongPauses: "Long pauses",
      fluencyFillers: "Filler words",
      paceSlow: "Slow",
      paceSteady: "Steady",
      paceFast: "Fast",
      maxPausePrefix: "max",
      noFillersDetected: "None detected",
      showTranscript: "Show transcript",
      hideTranscript: "Hide transcript",
    },
    progress: {
      eyebrow: "Personal Analytics",
      title: "My Learning Progress",
      subtitle: "Track your IELTS band trajectory, skill balance, and completed exercises.",
      generalSubtitle: "Track your completed exercises, vocabulary mastery, and daily study streak.",
      bestOverallBand: "Best Overall Band",
      completedMockExams: "Completed Mock Exams",
      gradedExercises: "Completed Exercises",
      averageScoreLabel: "Average Exercise Score",
      vocabMasteredLabel: "Words Mastered",
      studyStreakLabel: "Current Streak",
      recentGradedExercises: "Recent Completed Exercises",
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
      tabTuition: "Tuition Slips",
      tabAudit: "Audit Log",
      tuitionTitle: "Tuition Slip Generator",
      tuitionSubtitle: "Create monthly tuition notices, calculate hours and discounts, generate payment QR codes, and export PNG or PDF.",
      openFullView: "Full screen",
      openNewTab: "Open in new tab",
      backToAdmin: "Back to Admin Console",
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
      sectionNamesCrossLocaleNote: "Default English labels automatically translate in Vietnamese. Entering a custom name applies that label across both languages.",
      restoreDefaultLabels: "Restore Default Labels",
      saveSectionNames: "Save Section Names",
      sidebarPreview: "Sidebar Preview",
      accessTogglesTitle: "Access & Feature Toggles",
      allowSelfReg: "Allow student self-registration",
      enableJoinNewClasses: "Enable join codes on newly created classrooms",
      enableVocabToggle: "Enable Vocabulary section",
      enablePracticeToggle: "Enable IELTS Practice Mode (untimed)",
      enableNotesToggle: "Enable Exam Notes & Bookmarks drawer",
      enableTranscriptionToggle: "Enable on-demand audio & video transcription",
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
      classRequestsTitle: "Pending Class Requests",
      classRequestsSub: "Approve or decline student requests to join or switch classrooms.",
      noClassRequests: "No pending classroom requests right now.",
      teacherCodeCol: "Teacher Code",
      regenerateTeacherCode: "New Code",
      editUser: "Edit",
      editUserTitle: "Edit User",
      saveUser: "Save Changes",
      userUpdatedFor: "Updated account for",
      updateUserFailed: "Unable to update user",
      assignedTeacherField: "Assigned Teacher (1-on-1)",
      noAssignedTeacher: "None",
      studentClassroomField: "Classroom",
      noClassroomOneOnOne: "None (1-on-1)",
      enableIeltsOneOnOneLabel: "Enable IELTS Mode (1-on-1)",
      enableIeltsOneOnOneHint: "Grants IELTS Practice access without joining an IELTS class.",
      ieltsIncludedByClassHint: "Already included via their IELTS classroom.",
      classroomTeacherUpdatedMsg: "Classroom teacher reassigned.",
      updateClassroomFailed: "Unable to update classroom",
      deleteUser: "Delete",
      deleteUserTitle: "Delete User Account?",
      deleteUserBodyStudent: "This permanently deletes this student account along with their submissions, vocabulary progress, and class enrollments. This cannot be undone.",
      deleteUserBodyStaff: "This permanently deletes this account. Any classrooms, exercises, or tests they created will be preserved and transferred to your admin account.",
      confirmDeleteUser: "Delete Permanently",
      userDeletedMsg: "Deleted account",
      deleteUserFailed: "Unable to delete user",
      searchUsersPlaceholder: "Search by name or email...",
      classroomDeletedMsg: "Classroom deleted permanently.",
      emailSectionTitle: "Email & Verification",
      smtpConfiguredBadge: "Email Connected",
      smtpNotConfiguredBadge: "Email Not Configured",
      emailVerificationModeLabel: "Student Email Verification",
      emailVerificationModeHint: "Applies to new student registrations when outbound email is configured.",
      emailVerifyOff: "Off — no verification required",
      emailVerifySoft: "Reminder banner — students can start right away",
      emailVerifyStrict: "Required — students must verify before signing in",
      smtpSenderInfo: "Sending as {from} via {host}.",
      smtpNotConfiguredHint: "Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM in your server environment file to enable verification and password recovery emails.",
      testEmailRecipientLabel: "Send test email to",
      sendTestEmailBtn: "Send Test Email",
      testEmailSentMsg: "Test email sent to {email}.",
      testEmailFailed: "Could not send test email.",
      emailTemplatesTitle: "Email Templates",
      emailTemplatesSub: "Customize the verification and password recovery emails sent to users in English and Vietnamese.",
      templateVerifyTab: "Email Verification",
      templateResetTab: "Password Reset",
      insertVariableLabel: "Insert variable",
      emailFieldSubject: "Subject",
      emailFieldTitle: "Heading",
      emailFieldButton: "Button label",
      emailFieldBody: "Message body",
      emailFieldExpiry: "Expiry note",
      emailFieldFooter: "Footer text",
      resetTemplateBtn: "Reset to Default",
      saveEmailTemplatesBtn: "Save Email Templates",
      emailPreviewLabel: "Live Email Preview",
      driveStorageStatLabel: "Google Drive Storage",
      driveSectionTitle: "Google Drive Cloud Storage",
      driveSectionSub: "Automatically offload large videos and documents to designated folders in your personal Google Drive while keeping files private inside the LMS.",
      driveConnectedBadge: "Google Drive Connected",
      drivePausedBadge: "Connected (Paused)",
      driveNotConnectedBadge: "Not Connected",
      driveEnvManagedBadge: "Configured via Server Env",
      driveEnabledLabel: "Enable Google Drive offloading for large videos & documents",
      driveClientIdLabel: "OAuth Client ID",
      driveClientSecretLabel: "OAuth Client Secret",
      driveClientSecretPlaceholder: "Paste your Google OAuth Client Secret",
      driveClientSecretSavedPlaceholder: "Saved — leave blank to keep current secret",
      driveVideosFolderLabel: "Videos Folder ID or URL",
      driveVideosFolderHint: "Paste a Google Drive folder link or folder ID where large videos will be stored.",
      driveDocumentsFolderLabel: "Documents Folder ID or URL",
      driveDocumentsFolderHint: "Paste a Google Drive folder link or folder ID where large documents will be stored.",
      driveThresholdLabel: "Offload Threshold (MB)",
      driveThresholdHint: "Files larger than this size (default: 30 MB) are routed to Google Drive; smaller files stay on local disk.",
      driveMaxSizeLabel: "Max Cloud File Size (MB)",
      driveMaxSizeHint: "Maximum size allowed for Google Drive uploads (10–500 MB, default: 300 MB).",
      driveCallbackUrlLabel: "Authorized Redirect URI",
      driveCallbackUrlHint: "Add this exact URL under Authorized redirect URIs in your Google Cloud OAuth Client.",
      driveCopyUrl: "Copy",
      driveCopiedUrl: "Copied",
      driveConnectedAccount: "Connected account",
      driveSaveBtn: "Save Drive Settings",
      driveConnectBtn: "Connect Google Drive",
      driveReconnectBtn: "Reconnect Account",
      driveTestBtn: "Test Connection",
      driveDisconnectBtn: "Disconnect",
      driveSetupGuideTitle: "Quick Setup Guide (Personal Google Account)",
      driveSetupStep1: "In Google Cloud Console, enable the Google Drive API and create an OAuth 2.0 Web Application credential.",
      driveSetupStep2: "Add the Authorized Redirect URI above to your OAuth client, and publish the OAuth consent screen (Production) so your refresh token does not expire every 7 days.",
      driveSetupStep3: "Create two folders in Google Drive (e.g. LMS Videos and LMS Documents), then paste their folder URLs or IDs below.",
      driveSetupStep4: "Click Save Drive Settings, then click Connect Google Drive and authorize access.",
      driveSavedMsg: "Google Drive settings saved.",
      driveConnectedMsg: "Personal Google Drive connected and enabled!",
      driveDisconnectedMsg: "Google Drive account disconnected.",
      driveTestSuccessMsg: "Connection verified — both folders are ready.",
      driveTestPartialMsg: "Connected to Google Drive, but one or more designated folders could not be verified.",
      driveTestFailed: "Could not reach Google Drive. Please check your credentials or reconnect.",
      driveQuotaLabel: "Drive quota used",
      driveVideosFolderStatus: "Videos folder",
      driveDocumentsFolderStatus: "Documents folder",
      driveFolderOk: "Writable",
      driveSaveCredsFirst: "Enter and save your OAuth Client ID and Client Secret first.",
      driveDisconnectConfirmTitle: "Disconnect Google Drive?",
      driveDisconnectConfirmBody: "New uploads above the local limit will be blocked until reconnected, and existing Drive-hosted files will be unreadable until reconnected.",
      bandListeningTitle: "Listening (AC & GT)",
      bandAcademicReadingTitle: "Academic Reading",
      bandGeneralReadingTitle: "General Reading",
      controlsNavGeneral: "Access & Learning",
      controlsNavGeneralSub: "Registration, study tools & defaults",
      controlsNavStorage: "Storage & Uploads",
      controlsNavStorageSub: "File limits & cloud storage",
      controlsNavEmail: "Email & Templates",
      controlsNavEmailSub: "Verification policy & email copy",
      controlsNavMaintenance: "System & Maintenance",
      controlsNavMaintenanceSub: "Maintenance banner & factory reset",
      controlsAccessCardTitle: "Registration & Classroom Access",
      controlsAccessCardSub: "Control how new students sign up and join classrooms.",
      controlsLearningCardTitle: "Learning Features & Study Defaults",
      controlsLearningCardSub: "Enable optional study tools and set starting preferences for learners.",
      controlsStorageCardTitle: "Server Upload Limit",
      controlsStorageCardSub: "Set the maximum size for files stored directly on your server.",
      controlsEmailPolicySub: "Choose whether new students must confirm their email and test outbound delivery.",
      controlsMaintenanceCardTitle: "Maintenance Banner",
      controlsMaintenanceCardSub: "Display a temporary notice across the workspace for teachers and students.",
      controlsDangerZoneTitle: "Reset Settings",
      controlsDangerZoneSub: "Restore branding, section labels, and system policies to their original defaults. Accounts, classrooms, and study data remain untouched.",
      resetDefaultsConfirmTitle: "Reset all settings to defaults?",
      resetDefaultsConfirmBody: "This restores branding, custom sidebar labels, feature toggles, and defaults. User accounts, classrooms, materials, and student work will remain untouched.",
      unsavedChangesBadge: "Unsaved",
      saveSectionBtn: "Save Changes",
      clearNoticeBtn: "Clear Notice",
      maintenanceActiveBadge: "Active",
      maintenanceInactiveBadge: "Inactive",
      featuresActiveSummary: "{active}/{total} enabled",
      localLimitSummary: "Up to {mb} MB",
      driveReadySummary: "Cloud active",
      emailConnectedSummary: "Connected",
      emailNotSetSummary: "Not set",
      storageOpsTitle: "Storage, Caches & Transcription Queue",
      storageOpsSubtitle: "Monitor disk usage, clear regenerable caches, move large local files to Google Drive, and manage audio transcription jobs.",
      storageLocalUploads: "Local Uploads",
      storageCloudFiles: "Google Drive",
      storageCaches: "Audio & Preview Caches",
      storageDatabase: "Database",
      storageFilesUnit: "files",
      storageTtsLabel: "Audio",
      storagePreviewLabel: "Previews",
      pruneTtsBtn: "Clear audio cache",
      prunePreviewBtn: "Clear preview cache",
      offloadDriveBtn: "Move large files to Drive",
      offloadDriveConfirmTitle: "Move large local files to Google Drive?",
      offloadDriveConfirmBody: "Up to 5 local videos or documents above your threshold will be uploaded to Google Drive and removed from local disk after verification.",
      pruneCacheConfirmTitle: "Clear cached files?",
      pruneCacheConfirmBody: "Cached files will be removed to free disk space and regenerated automatically on demand.",
      queueTitle: "Transcription Queue",
      queueRuntimeActive: "Active",
      queueRuntimeIdle: "Idle",
      queueRuntimeReady: "Ready (up to {max})",
      queueWorkersActive: "{active}/{max} active",
      queueClearFailedBtn: "Clear failed",
      queueColFile: "Media file",
      queueColStatus: "Status",
      queueColUpdated: "Updated",
      queueColActions: "Actions",
      queueEmpty: "No transcription jobs recorded yet.",
      queueRetryBtn: "Retry",
      queueCancelBtn: "Cancel",
      queueStatusQueued: "Queued",
      queueStatusProcessing: "Processing",
      queueStatusReady: "Ready",
      queueStatusFailed: "Failed",
      storageRefreshAria: "Refresh storage metrics",
      storageActionSuccess: "Storage action completed.",
      storageLoadError: "Could not load storage and queue metrics.",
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
      rubricBreakdown: "Writing Rubric Breakdown",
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
      submittedAttachmentLabel: "Submitted file",
      adjustedTag: "adjusted",
      teacherNotePrefix: "Teacher note",
      bandPrefix: "Band",
      noSkillDataYet: "No graded skill data yet.",
      averageBandLabel: "Average Band",
      bandTrajectoryEmpty: "Complete an IELTS mock test to see your band trajectory.",
      trajectorySinglePointHint: "Complete a second graded mock exam to connect your trend line.",
      overallLabel: "Overall",
      writingT1Short: "Writing T1",
      writingT2Short: "Writing T2",
      waveformScrubberLabel: "Speaking audio timeline",
      jumpToNoteAt: "Jump to note at {time}: {label}",
      criterionTaTrFc: "TA/TR/FC",
      criterionCc: "CC",
      criterionLexical: "Lexical",
      criterionGrammar: "Grammar",
      criterionPronunciation: "Pronunc.",
      retryMissedBtn: "Retry missed",
      retryMissedTitle: "Retry Missed Questions",
      retryMissedSubtitle: "Practice only the items you missed. Your original graded score will not change.",
      retryCheckBtn: "Check",
      retryResetBtn: "Reset drill",
      retryFixedProgress: "fixed",
      retryAllFixedTitle: "All missed items fixed!",
      retryPrevWrongPrefix: "Previous answer",
      retryShowAnswer: "Reveal answer",
      listeningAudioReview: "Listening Audio & Transcript",
    },
    schedule: {
      eyebrow: "Lessons & Meetings",
      title: "My Schedule",
      subtitleTeacher: "Manage upcoming classroom sessions, 1-on-1 tutoring slots, and attendance.",
      subtitleStudent: "View upcoming classes, 1-on-1 lessons, and join meeting links.",
      newSessionBtn: "Schedule Session",
      modalSub: "Schedule a 1-on-1 tutoring lesson or a classroom session.",
      typeOneOnOne: "1-on-1 Student",
      filterClasses: "Classes",
      oneOnOneDefaultTitle: "1-on-1 Lesson",
      studentSessionsTitle: "Sessions & Attendance",
      scheduleOneOnOne: "Schedule 1-on-1",
      openFullSchedule: "Full schedule",
      noSessionsForStudent: "No sessions scheduled for this student yet.",
      emptyTitle: "No sessions scheduled",
      emptyDescTeacher: "Schedule a classroom session or 1-on-1 tutoring lesson to get started.",
      emptyDescStudent: "Your upcoming classes and 1-on-1 lessons will appear here.",
      lessonSummaryLabel: "Lesson summary / recap (optional)",
      lessonSummaryPh: "Key takeaways, grammar points, or homework notes from this lesson...",
      lessonBundleTitle: "Lesson Bundle",
      attachResourcesLabel: "Attach materials, vocab decks, or homework",
      addResourceBtn: "Attach",
      resourceTypeMaterial: "Material",
      resourceTypeVocab: "Vocab Deck",
      resourceTypeExercise: "Exercise",
      resourceTypeIelts: "IELTS Test",
      selectResourcePlaceholder: "Select an item to attach...",
      noResourcesAttached: "No resources attached yet.",
      removeResource: "Remove attached resource",
    },
    attendance: {
      modalTitle: "Session Attendance",
      markBtn: "Attendance",
      saveBtn: "Save Attendance",
      markAllPresent: "Mark all present",
      defaultDurationLabel: "Session length",
      durationOverride: "Attended minutes",
      notePlaceholder: "Optional note (e.g., joined late, makeup lesson)...",
      noStudents: "No students enrolled for this session.",
      loadError: "Could not load attendance roster.",
      saveError: "Could not save attendance. Please try again.",
      markedCount: "{n} marked",
      statusPresent: "Present",
      statusLate: "Late",
      statusAbsent: "Absent",
      statusExcused: "Excused",
      statusMakeup: "Makeup",
    },
    audience: {
      label: "Audience",
      allStudents: "All students",
      specificClassroom: "Specific class",
      ieltsStudents: "IELTS students",
      communicationStudents: "Communication students",
      specificStudent: "Specific student",
      privateOnly: "Only Me (Private)",
      classroomLabel: "Class",
      studentLabel: "Student",
      noClassroomsOption: "No active classes",
      noStudentsOption: "No students available",
      selectClassroomError: "Please select a class.",
      selectStudentError: "Please select a student.",
    },
    transcript: {
      panelTitle: "Transcript",
      loading: "Loading transcript...",
      loadError: "Could not load transcript.",
      generateBtn: "Generate Transcript",
      generatingBtn: "Generating...",
      regenerateBtn: "Regenerate",
      retryBtn: "Retry",
      generateError: "Could not start transcription. Please try again.",
      saveError: "Could not save transcript edits.",
      emptyEditError: "Transcript cannot be empty.",
      statusReady: "Ready",
      statusQueued: "Queued",
      statusProcessing: "Transcribing",
      editedBadge: "Edited",
      processingNotice: "Generating transcript in the background. You can keep working and check back shortly.",
      generatingPart: "Transcribing part",
      ieltsGeneratedSuccess: "Transcript generated. Review and save your test changes.",
      failedFallback: "Transcription did not complete. Please try again.",
      emptyHint: "Generate a timestamped transcript or upload subtitles to enable video captions and dictation practice.",
      uploadOnlyHint: "Upload a subtitle file to enable captions and sentence-by-sentence dictation.",
      uploadSubtitlesBtn: "Upload Subtitles",
      subtitlesUploaded: "Subtitles uploaded and synced.",
      invalidSubtitleFile: "Could not read any subtitle cues from this file. Please upload a valid VTT or SRT subtitle file.",
      clickLineHint: "Click any timestamp or line to jump straight to that moment.",
      clickLineAndWordHint: "Click a line to jump to that moment, or double-click any word to save it to Vocabulary.",
      searchPlaceholder: "Search transcript...",
      noMatchingLines: "No matching lines found.",
      jumpToTimestamp: "Jump to this timestamp",
      doubleClickSaveWord: "Double-click to save to Vocabulary",
      saveSelectionTooltip: "Save selected phrase to Vocabulary",
      wordSaved: "Saved \"{word}\" to Vocabulary.",
      wordAlreadySaved: "\"{word}\" is already in your Vocabulary deck.",
      saveWordError: "Could not save word to Vocabulary.",
      captionsTrackLabel: "English",
      loopSentenceBtn: "Loop this sentence",
      stopLoopBtn: "Stop loop",
      loopingBanner: "Looping",
      loopRecordBtn: "Record voice",
      loopStopRecordBtn: "Stop",
      loopPlayVoiceBtn: "Play mine",
    },
    dictation: {
      eyebrow: "LISTENING DICTATION",
      subtitle: "Listen to each sentence and type what you hear.",
      ieltsSubtitle: "Practice IELTS Listening one sentence at a time with instant word feedback.",
      practiceBtn: "Practice Dictation",
      shortBtn: "Dictation",
      backToMaterials: "Back to Materials",
      backToTest: "Back to Test Lobby",
      notReadyTitle: "Dictation not ready yet",
      notReadyTeacherHint: "Generate a transcript below to unlock sentence-by-sentence dictation for this file.",
      notReadyStudentDesc: "A transcript has not been generated for this recording yet.",
      ieltsNotReadyTeacherDesc: "Open the test editor and click Generate Transcript on the Listening audio to enable dictation practice.",
      ieltsUnavailableTitle: "Dictation is unavailable right now",
      ieltsUnavailableDesc: "Dictation practice is only available in Practice Mode and outside active Exam sessions.",
      sentenceCounter: "Sentence {current} of {total}",
      completedLabel: "Checked",
      avgAccuracyLabel: "Accuracy",
      playSentenceBtn: "Play",
      pauseBtn: "Pause",
      replayBtn: "Replay",
      loopLabel: "Loop",
      shortcutHint: "Shortcuts: Alt + R to replay · Ctrl + Space to play/pause · Enter to check / next · Ctrl + ←/→ to switch sentences",
      typeWhatYouHear: "Type what you hear",
      inputPlaceholder: "Listen carefully and type the sentence here...",
      checkBtn: "Check",
      hintBtn: "Hint",
      showAnswerBtn: "Show Answer",
      hideAnswerBtn: "Hide Answer",
      prevBtn: "Previous",
      nextBtn: "Next",
      finishBtn: "Finish",
      perfectMatch: "Perfect match!",
      matchedSummary: "{matched} of {total} words matched",
      clickWordToSave: "Click any word to save to Vocabulary",
      referenceSentence: "Reference sentence",
      jumpToSentence: "Jump to sentence",
      summaryTitle: "Dictation Session Complete",
      summarySubtitle: "Great focus! Review any tricky sentences or practice the recording again.",
      reviewSentences: "Review Sentences",
      practiceAgain: "Practice Again",
      bestScoreBadge: "Best",
    },
    analytics: {
      questionTypesTitle: "Accuracy by Question Type",
      questionTypesSub: "Weakest question types appear first to guide focused practice.",
      questionTypesEmpty: "Complete objective sections or exercises to see your breakdown by question type.",
      dictationHistoryTitle: "Listening Dictation Progress",
      dictationHistorySub: "Saved audio dictation sessions and best accuracy scores.",
      dictationAttemptsUnit: "sessions",
      dictationCompletedTag: "Completed",
      dictationInProgressTag: "In progress",
      dictationTracksPracticed: "Tracks practiced",
      dictationAvgBest: "Average best accuracy",
      dictationActiveStudents: "Students practicing",
    },
    notFound: {
      eyebrow: "Error 404",
      title: "Page not found",
      desc: "The page you are looking for does not exist or may have been moved.",
      goHome: "Back to home",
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
      studentSingular: "học viên",
      loading: "Đang tải",
      off: "Tắt",
      errorTitle: "Đã xảy ra lỗi",
      errorDesc: "Một lỗi ngoài ý muốn đã làm gián đoạn trang này. Tiến độ đã lưu của bạn vẫn an toàn.",
      tryAgain: "Thử lại",
      goDashboard: "Trang chủ",
      online: "Đang trực tuyến",
      offline: "Ngoại tuyến",
      onlineNow: "đang trực tuyến",
      statusCol: "Trạng thái",
      onlineStudentsTitle: "Học viên đang trực tuyến",
      noStudentsOnline: "Hiện không có học viên nào trực tuyến.",
      mins: "phút",
      previous: "Trước",
      next: "Tiếp",
      reset: "Đặt lại",
      deployedVersionLabel: "Phiên bản triển khai",
      loadingPageLabel: "Đang tải trang",
      errorRefPrefix: "Mã lỗi:",
      copied: "Đã sao chép vào bộ nhớ tạm",
    },
    roles: {
      ADMIN: "QUẢN TRỊ",
      TEACHER: "GIÁO VIÊN",
      STUDENT: "HỌC VIÊN",
      generalStudent: "Học viên Giao tiếp",
      ieltsStudent: "Học viên IELTS",
      oneOnOne: "Học kèm 1-1",
      workspaceAdmin: "Bảng Quản Trị Hệ Thống",
      workspaceTeacher: "Không Gian Giáo Viên",
      workspaceStudent: "Góc Học Tập Học Viên",
    },
    nav: {
      dashboard: "Trang chủ",
      schedule: "Lịch học",
      classrooms: "Lớp học",
      exercises: "Bài tập",
      grading: "Hàng chờ chấm",
      gradingShort: "Chấm bài",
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
      quickSearch: "Tìm nhanh",
      quickSearchPlaceholder: "Chuyển nhanh tới học viên, lớp học, bộ từ vựng hoặc bài tập...",
      quickSearchHint: "Nhập tên học viên hoặc tiêu đề để mở nhanh.",
      quickSearchEmpty: "Không tìm thấy kết quả phù hợp.",
      quickSearchError: "Không thể tải kết quả tìm kiếm. Vui lòng thử lại.",
      quickSearchPlaceholderStudent: "Tìm bộ từ vựng, bài tập, tài liệu...",
      quickJumpHeading: "Chuyển nhanh",
      quickJumpBadge: "Trang",
      openMenuLabel: "Mở menu",
      closeMenuLabel: "Đóng menu",
      primaryNavLabel: "Điều hướng chính",
      mobileNavLabel: "Điều hướng di động",
      skipToMain: "Bỏ qua đến nội dung chính",
      unreadNotificationsLabel: "Thông báo ({count} chưa đọc)",
      toggleColorModeLabel: "Đổi chế độ sáng tối",
      closeModalLabel: "Đóng hộp thoại",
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
      signInSubtitle: "Đăng nhập để vào lớp học tiếng Anh, bài tập và từ vựng của bạn.",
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
      registerSubtitle: "Nhập mã giáo viên hoặc mã lớp học để tạo tài khoản học viên.",
      fullName: "Họ và tên",
      fullNamePlaceholder: "Nguyễn Văn A",
      inviteCodeLabel: "Mã giáo viên hoặc mã lớp",
      inviteCodePlaceholder: "vd: TCH-AB12CD hoặc ENG-70A1",
      inviteCodeHint: "Nhập mã giáo viên để học Giao tiếp 1-1, hoặc mã lớp để tham gia lớp học ngay.",
      passwordRule: "Tối thiểu 8 ký tự",
      createPasswordPlaceholder: "Tạo mật khẩu mạnh",
      creatingAccount: "Đang tạo tài khoản...",
      alreadyHaveAccount: "Đã có tài khoản?",
      forgotPasswordLink: "Quên mật khẩu?",
      forgotTitle: "Khôi phục mật khẩu",
      forgotSubtitle: "Nhập email tài khoản của bạn để nhận liên kết đặt lại mật khẩu.",
      forgotError: "Không thể gửi email đặt lại mật khẩu. Vui lòng thử lại.",
      smtpUnavailableHelp: "Tính năng khôi phục qua email hiện chưa được bật. Vui lòng liên hệ giáo viên hoặc quản trị viên để được cấp lại mật khẩu.",
      resetEmailSentTitle: "Kiểm tra hộp thư của bạn",
      resetEmailSentBody: "Nếu email này khớp với một tài khoản, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu. Liên kết có hiệu lực trong 30 phút.",
      sendResetLinkBtn: "Gửi liên kết đặt lại",
      resetTitle: "Tạo mật khẩu mới",
      resetSubtitle: "Nhập mật khẩu mới cho tài khoản của bạn.",
      resetInvalidError: "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
      requestNewResetLink: "Yêu cầu liên kết mới",
      passwordResetSuccessMsg: "Mật khẩu đã được cập nhật. Bạn có thể đăng nhập ngay bây giờ.",
      goToVerifyEmail: "Xác nhận email",
      verifyEmailTitle: "Xác nhận email",
      verifyEmailSubtitle: "Nhập mã xác nhận 6 chữ số được gửi tới hộp thư của bạn.",
      verifyEmailSentTo: "Chúng tôi đã gửi liên kết và mã xác nhận 6 chữ số tới {email}.",
      verifyingEmail: "Đang xác nhận địa chỉ email...",
      emailVerifiedTitle: "Đã xác nhận email",
      emailVerifiedBody: "Địa chỉ email của bạn đã được xác nhận. Đang chuyển về trang chủ...",
      verifyInvalidError: "Liên kết hoặc mã xác nhận không hợp lệ hoặc đã hết hạn.",
      enterSixDigitCode: "Vui lòng nhập đủ 6 chữ số từ email.",
      verificationCodeLabel: "Mã xác nhận 6 chữ số",
      verifyEmailBtn: "Xác nhận email",
      resendVerificationBtn: "Gửi lại email xác nhận",
      verificationResentMsg: "Đã gửi lại email xác nhận mới.",
      resendError: "Không thể gửi lại email xác nhận.",
      verifyBannerText: "Vui lòng xác nhận email ({email}) để có thể khôi phục tài khoản khi cần.",
      enterCodeBtn: "Nhập mã",
      resendShort: "Gửi lại",
      resendCooldownShort: "{label} ({sec} giây)",
      registrationDisabled:
        "Đăng ký tự do hiện đã được quản trị viên tạm tắt. Vui lòng liên hệ giáo viên hoặc quản trị viên để được cấp tài khoản.",
      backToSignIn: "Quay lại đăng nhập",
      signInFailed: "Đăng nhập thất bại.",
      networkSignInError: "Lỗi kết nối khi đăng nhập.",
      unableCreateAccount: "Không thể tạo tài khoản.",
      networkRegisterError: "Lỗi kết nối khi đăng ký.",
      unableCompleteSetup: "Không thể hoàn tất thiết lập.",
      networkSetupError: "Lỗi kết nối khi tạo tài khoản quản trị.",
      verificationEmailDelayed: "Tài khoản đã được tạo nhưng tạm thời chưa gửi được email xác nhận. Hãy bấm Gửi lại ở bước tiếp theo.",
      errors: {
        RATE_LIMITED: "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.",
        INVALID_BODY: "Dữ liệu yêu cầu không hợp lệ. Vui lòng kiểm tra lại.",
        INVALID_CREDENTIALS: "Email hoặc mật khẩu không chính xác.",
        EMAIL_NOT_VERIFIED: "Vui lòng xác nhận địa chỉ email trước khi đăng nhập.",
        LOGIN_SERVER_ERROR: "Hiện không thể đăng nhập. Vui lòng thử lại sau.",
        SETUP_REQUIRED: "Vui lòng hoàn tất bước thiết lập quản trị viên ban đầu trước.",
        SELF_REGISTRATION_DISABLED: "Tính năng tự đăng ký hiện đã được quản trị viên tạm tắt.",
        INVALID_REGISTER_DETAILS: "Thông tin đăng ký chưa hợp lệ. Vui lòng kiểm tra lại.",
        EMAIL_ALREADY_EXISTS: "Địa chỉ email này đã được sử dụng cho một tài khoản khác.",
        INVALID_INVITE_CODE: "Mã giáo viên hoặc mã lớp không hợp lệ. Vui lòng kiểm tra lại mã từ giáo viên.",
        CLASSROOM_JOIN_DISABLED: "Lớp học này hiện tạm tắt tham gia bằng mã.",
        REGISTER_SERVER_ERROR: "Hiện không thể tạo tài khoản. Vui lòng thử lại sau.",
        SMTP_NOT_CONFIGURED: "Dịch vụ gửi email hiện chưa được bật. Vui lòng liên hệ giáo viên hoặc quản trị viên.",
        INVALID_EMAIL: "Vui lòng nhập một địa chỉ email hợp lệ.",
        FORGOT_SERVER_ERROR: "Hiện không thể xử lý yêu cầu. Vui lòng thử lại sau.",
        INVALID_RESET_DETAILS: "Vui lòng nhập mật khẩu mới hợp lệ (tối thiểu 8 ký tự).",
        RESET_TOKEN_INVALID: "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu liên kết mới.",
        RESET_TOKEN_USED: "Liên kết đặt lại mật khẩu này đã được sử dụng.",
        RESET_SERVER_ERROR: "Hiện không thể đặt lại mật khẩu. Vui lòng thử lại sau.",
        SETUP_ALREADY_COMPLETED: "Thiết lập quản trị ban đầu đã hoàn tất trước đó.",
        INVALID_SETUP_DETAILS: "Thông tin tài khoản quản trị chưa hợp lệ. Vui lòng kiểm tra lại.",
        SETUP_SERVER_ERROR: "Hiện không thể hoàn tất thiết lập quản trị viên.",
        VERIFY_INVALID_REQUEST: "Yêu cầu xác nhận không hợp lệ.",
        VERIFY_LINK_INVALID: "Liên kết xác nhận không hợp lệ hoặc đã hết hạn.",
        VERIFY_CODE_FORMAT: "Vui lòng nhập đủ mã xác nhận gồm 6 chữ số.",
        VERIFY_CODE_INVALID: "Mã xác nhận không đúng hoặc đã hết hạn.",
        VERIFY_MISSING_INPUT: "Vui lòng cung cấp liên kết xác nhận hoặc mã 6 chữ số.",
        ACCOUNT_INACTIVE: "Tài khoản này hiện đang bị tạm khóa.",
        VERIFY_CODE_USED: "Mã xác nhận này đã được sử dụng.",
        VERIFY_SERVER_ERROR: "Hiện không thể xác nhận email. Vui lòng thử lại sau.",
        RESEND_COOLDOWN: "Vui lòng đợi {seconds} giây trước khi yêu cầu gửi lại email xác nhận.",
        MAIL_DELIVERY_FAILED: "Hiện không thể gửi email xác nhận. Vui lòng thử lại sau ít phút.",
        RESEND_SERVER_ERROR: "Hiện không thể gửi lại email xác nhận. Vui lòng thử lại sau.",
      },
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
      exercisesDesc: "Giao bài tập, bài kiểm tra và luyện tập có cấu trúc kèm nhận xét chi tiết.",
      vocabTitle: "Từ vựng",
      vocabDesc: "Chia sẻ bộ thẻ từ vựng có phát âm và lịch ôn tập tự động.",
      overall: "Tổng điểm",
    },
    dashboard: {
      welcomeTeacher: "Chào mừng trở lại",
      teacherSubtitle: "Theo dõi bài chờ chấm, quản lý lớp học và xem điểm IELTS trung bình.",
      newExercise: "Tạo bài tập",
      openGradingQueue: "Mở hàng chờ chấm",
      activeClassrooms: "Lớp học đang mở",
      pendingGrading: "Bài chờ chấm",
      avgOverallBand: "Điểm tổng trung bình",
      exerciseLibrary: "Thư viện bài tập",
      needsFeedback: "Bài cần chấm gấp",
      viewAll: "Xem tất cả",
      allGraded: "Tất cả bài nộp đã được chấm xong. Tuyệt vời!",
      yourClassrooms: "Lớp học của bạn",
      manageAll: "Quản lý tất cả",
      cohortAverages: "Điểm trung bình IELTS",
      cohortAveragesSub: "Điểm trung bình trên các bài thi thử đã chấm.",
      hiStudent: "Xin chào",
      studentSubtitle: "Làm bài tập được giao, luyện thi thử IELTS đủ 4 kỹ năng và xem nhận xét từ giáo viên.",
      studentSubtitleGeneral: "Làm bài tập và đề kiểm tra được giao, ôn từ vựng và xem nhận xét từ giáo viên.",
      joinClassroom: "Vào lớp học",
      startIeltsPractice: "Bắt đầu luyện IELTS",
      latestOverallBand: "Điểm gần nhất",
      enrolledClassrooms: "Lớp đang tham gia",
      ieltsAttempts: "Lượt làm IELTS",
      returnedFeedback: "Bài đã hoàn thành",
      bandTrajectory: "Biểu đồ tiến bộ điểm",
      bandTrajectorySub: "Theo dõi sự tiến bộ của cả 4 kỹ năng qua từng bài thi thử.",
      recentIeltsReports: "Báo cáo IELTS gần đây",
      noIeltsYet: "Bạn chưa làm bài thi thử IELTS nào. Hãy vào mục Luyện thi IELTS để bắt đầu.",
      upcomingWork: "Bài tập sắp tới",
      joinHint: "Hãy xin mã lớp từ giáo viên hoặc quét mã QR để xem danh sách bài tập được giao.",
      latestGradedFeedback: "Nhận xét từ giáo viên",
      noFeedbackYet: "Bài tập đã hoàn thành và nhận xét từ giáo viên sẽ hiện ở đây.",
      assignedTeacher: "Giáo viên phụ trách",
      oneOnOneMode: "Tiếng Anh Giao tiếp 1-1",
      pendingClassRequest: "Yêu cầu vào lớp đang chờ duyệt",
      pendingTeacherApproval: "Đang chờ giáo viên phê duyệt",
      pendingAdminApproval: "Đang chờ quản trị viên phê duyệt",
      noUpcomingWork: "Hiện không có bài tập nào chưa làm. Làm tốt lắm!",
      inactiveStudentsTitle: "Cần nhắc nhở",
      inactiveStudentsSub: "Học viên chưa có hoạt động trong hơn 5 ngày.",
      exerciseUnitSingular: "bài tập",
      listeningShortPrefix: "Nghe",
      readingShortPrefix: "Đọc",
    },
    classrooms: {
      eyebrow: "Lớp học & Danh sách",
      title: "Lớp học",
      subtitle: "Quản lý lớp tiếng Anh, chia sẻ mã mời hoặc mã QR và giao bài tập.",
      joinWithCode: "Tham gia bằng mã",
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
      joinModalTitle: "Tham gia bằng mã hoặc QR",
      joinModalSub: "Nhập mã lớp để vào lớp học, hoặc mã giáo viên để kết nối học 1-1.",
      joinCodeLabel: "Mã tham gia",
      scanQrCode: "Quét mã QR",
      hideQrScanner: "Ẩn máy quét QR",
      createError: "Không thể tạo lớp học",
      joinError: "Không thể tham gia lớp học",
      calendar: "Lịch học",
      calendarTitle: "Lịch học & Hạn nộp",
      calendarSub: "Quản lý lịch học, đường dẫn phòng họp trực tuyến và hạn nộp bài tập.",
      overdue: "Đã quá hạn",
      thisWeek: "Tuần này",
      upcoming: "Sắp tới",
      past: "Trước đây",
      noDeadlines: "Chưa có buổi học hay hạn nộp nào.",
      scheduleSession: "Lên lịch học",
      editSession: "Chỉnh sửa buổi học",
      sessionModalSub: "Thêm buổi học vào lịch lớp kèm đường dẫn phòng học (nếu có).",
      sessionTitle: "Tên buổi học",
      sessionTitlePh: "vd: Luyện đọc tuần 3",
      sessionDate: "Ngày học",
      startTime: "Giờ bắt đầu",
      endTime: "Giờ kết thúc",
      meetingLink: "Đường dẫn phòng học (không bắt buộc)",
      meetingLinkPh: "https://meet.google.com/... hoặc liên kết Zoom",
      locationLabel: "Phòng học hoặc ghi chú (không bắt buộc)",
      locationPh: "vd: Phòng 204 hoặc mang theo giáo trình",
      repeatWeekly: "Lặp lại hàng tuần",
      repeatOnce: "Không lặp lại",
      repeatWeeksUnit: "tuần",
      joinMeeting: "Vào phòng học",
      linkCopied: "Đã sao chép",
      liveNow: "Đang diễn ra",
      monthView: "Lịch tháng",
      agendaView: "Danh sách",
      today: "Hôm nay",
      upcomingClasses: "Lịch học sắp tới",
      noSessionsYet: "Chưa có buổi học nào được lên lịch.",
      noEventsOnDay: "Không có lịch học hay hạn nộp trong ngày này.",
      scheduledClassBadge: "Buổi học",
      deadlineBadge: "Hạn nộp",
      deleteSessionConfirm: "Xóa buổi học này?",
      sessionSaved: "Đã cập nhật lịch học.",
      saveSessionError: "Không thể lưu buổi học.",
      deleteSessionError: "Không thể xóa buổi học.",
      invalidSessionTimeError: "Giờ kết thúc phải sau giờ bắt đầu.",
      viewFullSchedule: "Xem toàn bộ lịch",
      weekdaysCsv: "T2,T3,T4,T5,T6,T7,CN",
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
      generalClassLabel: "Tiếng Anh Giao tiếp",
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
      openDateOptional: "Ngày mở (không bắt buộc)",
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
      colLatestBand: "Điểm gần nhất",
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
      teacherCodeTitle: "Mã giáo viên của bạn",
      teacherCodeHint: "Chia sẻ mã này cho học viên học 1-1 hoặc học viên Giao tiếp để đăng ký trực tiếp với bạn mà không cần vào lớp.",
      copyCode: "Sao chép mã",
      copiedCode: "Đã sao chép!",
      generalStudentsTitle: "Học viên 1-1",
      generalStudentsSub: "Học viên đăng ký bằng mã giáo viên của bạn và hiện chưa tham gia lớp học nào.",
      noGeneralStudents: "Chưa có học viên 1-1 nào. Hãy chia sẻ mã giáo viên để học viên đăng ký trực tiếp với bạn.",
      assignedTeacherLabel: "Giáo viên phụ trách",
      oneOnOneTutoring: "Tiếng Anh Giao tiếp 1-1",
      pendingRequestsTitle: "Yêu cầu vào lớp chờ duyệt",
      pendingRequestsSub: "Xem xét yêu cầu tham gia hoặc chuyển lớp của học viên.",
      ieltsJoinRequestLabel: "Xin vào lớp",
      classSwitchRequestLabel: "Xin chuyển lớp",
      approveBtn: "Phê duyệt",
      rejectBtn: "Từ chối",
      fromClassLabel: "Từ lớp",
      toClassLabel: "Sang lớp",
      myPendingRequestsTitle: "Yêu cầu lớp học đang chờ",
      ieltsJoinPendingNotice: "Yêu cầu tham gia lớp học đã được gửi tới giáo viên để phê duyệt.",
      switchPendingNotice: "Vì bạn đang ở trong một lớp khác, yêu cầu chuyển lớp đã được gửi tới quản trị viên để phê duyệt.",
      singleClassNote: "Mỗi học viên chỉ tham gia một lớp tại một thời điểm. Nhập mã lớp mới sẽ gửi yêu cầu chuyển lớp cho quản trị viên phê duyệt.",
      requestApprovedMsg: "Đã phê duyệt yêu cầu.",
      requestRejectedMsg: "Đã từ chối yêu cầu.",
      requestActionFailed: "Không thể xử lý yêu cầu.",
      rosterEyebrow: "Danh sách lớp",
      rosterTitle: "Học viên trong lớp",
      rosterSubtitle: "Thêm học viên bằng email hoặc chia sẻ mã tham gia lớp học.",
      backToClassPrefix: "Quay lại",
      removeStudentError: "Không thể xóa học viên khỏi lớp. Vui lòng thử lại.",
      bulkEnrollPartialNote: "Đã thêm {count} học viên. Một số dòng bị bỏ qua:",
      regenerateCodeError: "Không thể tạo mã mới. Vui lòng thử lại.",
      previousMonth: "Tháng trước",
      nextMonth: "Tháng sau",
      postAnnouncementError: "Không thể đăng thông báo. Vui lòng thử lại.",
      postReplyError: "Không thể gửi bình luận. Vui lòng thử lại.",
      deleteReplyError: "Không thể xóa bình luận. Vui lòng thử lại.",
      archivedToggle: "Lưu trữ lớp học này (ẩn khỏi danh sách hoạt động)",
      dangerZoneTitle: "Vùng nguy hiểm",
      deleteClassroom: "Xóa lớp học",
      deleteClassroomSub: "Xóa vĩnh viễn lớp học này cùng toàn bộ thông báo, lịch học và bài giao.",
      deleteClassroomConfirmTitle: "Xóa lớp học này?",
      deleteClassroomConfirmBody: "Bạn có chắc muốn xóa vĩnh viễn lớp học này không? Mọi thông báo, lịch học và bài giao trong lớp sẽ bị xóa. Thao tác này không thể hoàn tác.",
      deleteClassroomError: "Không thể xóa lớp học. Vui lòng thử lại.",
      removeStudentConfirmTitle: "Xóa học viên khỏi lớp?",
      removeStudentConfirmBody: "Xóa {name} khỏi lớp học này? Tài khoản và các bài đã nộp trước đây của học viên vẫn được giữ nguyên.",
      removeStudentBtn: "Xóa khỏi lớp",
      pinAnnouncement: "Ghim thông báo",
      unpinAnnouncement: "Bỏ ghim thông báo",
      editAnnouncement: "Sửa thông báo",
      deleteAnnouncement: "Xóa thông báo",
      updateAnnouncementError: "Không thể cập nhật thông báo. Vui lòng thử lại.",
      deleteAnnouncementError: "Không thể xóa thông báo. Vui lòng thử lại.",
      deleteAnnouncementConfirmTitle: "Xóa thông báo này?",
      deleteAnnouncementConfirmBody: "Thông báo này và toàn bộ bình luận bên dưới sẽ bị xóa vĩnh viễn.",
      editAssignmentTitle: "Chỉnh sửa bài giao",
      maxAttemptsLabel: "Số lượt làm tối đa",
      updateAssignmentError: "Không thể cập nhật bài giao. Vui lòng thử lại.",
      unassignBtn: "Gỡ giao bài",
      unassignConfirmTitle: "Gỡ bài đã giao?",
      unassignConfirmBody: "Thao tác này sẽ gỡ bài giao và các bài nộp gắn với lượt giao này. Bài tập hoặc đề thi gốc trong thư viện vẫn được giữ nguyên.",
      unassignError: "Không thể gỡ bài đã giao. Vui lòng thử lại.",
      cancelRequestBtn: "Hủy yêu cầu",
      requestCancelledMsg: "Đã hủy yêu cầu tham gia lớp.",
      deleteSessionConfirmBody: "Thao tác này sẽ xóa buổi học đã lên lịch cùng toàn bộ dữ liệu điểm danh gắn với buổi này. Không thể hoàn tác.",
      joinGroupPromptTitle: "Tham gia lớp học nhóm?",
      joinGroupPromptDesc: "Bạn đang học 1-1 cùng giáo viên phụ trách. Khi có mã lớp học nhóm, bạn có thể nhập tại đây bất cứ lúc nào.",
      analyticsEyebrow: "Phân tích",
      analyticsTitle: "Hiệu suất lớp học",
      analyticsSubtitle: "Điểm IELTS trung bình và tỷ lệ hoàn thành bài tập của lớp.",
      analyticsGradedMocks: "Bài thi thử đã chấm",
      analyticsMeanBand: "Điểm tổng trung bình",
      analyticsAvgBySkill: "Điểm trung bình theo kỹ năng",
      analyticsAssignmentCompletion: "Tiến độ hoàn thành bài tập",
      analyticsMostMissedTitle: "Câu hỏi trắc nghiệm IELTS hay sai nhất",
      analyticsMostMissedSub: "Các câu Nghe & Đọc xếp theo độ chính xác thấp nhất để hỗ trợ ôn tập.",
      analyticsTrackedItems: "câu đã theo dõi",
      analyticsMostMissedEmpty: "Độ chính xác từng câu sẽ hiển thị sau khi học viên nộp bài thi thử IELTS được giao.",
      analyticsColItem: "Câu",
      analyticsColSkill: "Kỹ năng",
      analyticsColType: "Dạng câu",
      analyticsColQuestion: "Câu hỏi",
      analyticsColCorrect: "Đúng",
      analyticsColAccuracy: "Độ chính xác",
      sectionsNavLabel: "Các mục trong lớp học",
      noEnrolledStudentsTitle: "Chưa có học viên nào trong lớp",
      noAnnouncementsYet: "Chưa có thông báo nào được đăng.",
      analyticsItemPrefix: "Câu ",
      archivedSectionLabel: "Lớp đã lưu trữ",
      noAvailableExercises: "Thư viện của bạn chưa có bài tập nào để giao.",
      createExerciseLink: "Tạo bài tập mới",
      noAvailableTests: "Thư viện của bạn chưa có đề thi thử IELTS nào để giao.",
      createTestLink: "Tạo đề thi thử IELTS",
      filterAll: "Tất cả",
      filterCommunication: "Giao tiếp",
      filterIelts: "IELTS",
      communicationClassBadge: "Giao tiếp",
      searchPlaceholder: "Tìm lớp học hoặc học viên 1-1...",
      clearFilters: "Xóa bộ lọc",
      classroomsSectionTitle: "Lớp học",
      noMatchingClassrooms: "Không có lớp học nào khớp với bộ lọc hiện tại.",
      noMatchingOneOnOne: "Không có học viên 1-1 nào khớp với bộ lọc hiện tại.",
      joinModeClassroom: "Mã lớp học",
      joinModeTeacher: "Mã giáo viên (1-1)",
      teacherCodeInputLabel: "Mã giáo viên",
      teacherCodeInputHint: "Hỏi giáo viên mã cá nhân của họ để kết nối trực tiếp làm học viên 1-1.",
      connectTeacherBtn: "Kết nối 1-1",
      teacherCodeConnectedNotice: "Bạn đã trở thành học viên 1-1 của giáo viên {name}.",
      teacherCodeAlreadyConnectedNotice: "Bạn đã là học viên 1-1 của giáo viên {name}.",
      teacherCodeBlockedByClassNote: "Bạn hiện đang theo học một lớp. Hãy liên hệ quản trị viên nếu muốn chuyển sang học 1-1.",
      oneOnOneIeltsTutoring: "IELTS 1-1",
      joinErrorInvalidCode: "Vui lòng nhập mã lớp hoặc mã giáo viên hợp lệ.",
      joinErrorCodeNotFound: "Không tìm thấy lớp học hoặc giáo viên nào với mã này. Vui lòng kiểm tra lại.",
      joinErrorAlreadyInClassroom: "Bạn đã tham gia lớp học này rồi.",
      joinErrorAlreadyAssignedOtherTeacher: "Bạn hiện đã được phân công một giáo viên 1-1 khác. Vui lòng liên hệ quản trị viên nếu muốn đổi giáo viên.",
      joinErrorClassroomArchived: "Lớp học này đã được lưu trữ và không còn tiếp nhận học viên mới.",
      joinErrorClassroomLocked: "Tính năng tham gia bằng mã của lớp học này hiện đang khóa. Vui lòng liên hệ giáo viên.",
      joinErrorRequestAlreadyPending: "Bạn đã có yêu cầu đang chờ duyệt cho lớp học này.",
      joinErrorFailed: "Không thể xử lý yêu cầu tham gia. Vui lòng thử lại.",
      joinErrorRateLimited: "Bạn đã thử tham gia quá nhiều lần. Vui lòng đợi một lát rồi thử lại.",
      joinStudentOnlyNotice: "Chỉ tài khoản học viên mới có thể tham gia bằng mã lớp hoặc mã giáo viên.",
      titleMinLengthError: "Tên lớp học cần ít nhất 3 ký tự.",
    },
    vocab: {
      eyebrow: "Ôn tập thông minh · Phát âm chuẩn",
      title: "Từ vựng",
      subtitle:
        "Ghi nhớ từ vựng bền vững qua thẻ ghi nhớ, trắc nghiệm, ghép cặp và nghe chép.",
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
      learningRateTitle: "Nhịp độ học",
      past30Days: "30 ngày qua",
      past7Days: "7 ngày qua",
      past3Days: "3 ngày qua",
      perDayUnit: "/ngày",
      activeDaysUnit: "ngày học",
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
      exampleTranslation: "Ví dụ tiếng Việt",
      exampleTranslationPh: "Bản dịch tiếng Việt của câu ví dụ (không bắt buộc)",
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
      slowAudio: "Chậm",
      loadingAudio: "Đang tải...",
      playingAudio: "Đang phát",
      listenSlow: "Nghe chậm",
      listenExample: "Nghe câu ví dụ",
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
      typeExampleMode: "Gõ câu ví dụ",
      examplePromptLabel: "Câu ví dụ",
      typeExamplePlaceholder: "Gõ lại câu ví dụ...",
      practiceTypeExample: "Tập gõ ví dụ",
      hideTypeExample: "Ẩn",
      exampleAccuracyLabel: "Độ chính xác câu ví dụ",
      exampleHintBtn: "Gợi ý",
      listenExampleHint: "Nghe câu ví dụ hoặc xem gợi ý phía trên rồi gõ lại cả câu.",
      multipleChoice: "Trắc nghiệm",
      termLabel: "Từ vựng",
      definitionLabel: "Định nghĩa",
      correctLabel: "đúng",
      correctBang: "Chính xác!",
      incorrectBang: "Chưa chính xác",
      matchCorrectFeedback: "Ghép đúng!",
      matchWrongFeedback: "Chưa khớp — thử lại nhé",
      exampleHiddenNotice: "Câu ví dụ tiếng Anh đang được ẩn — hãy nghe hoặc dựa vào bản dịch để gõ lại.",
      inlineExampleNeedsWork: "Chưa chính xác — xem các từ được đánh dấu bên dưới",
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
      shortcutHint: "Space: lật · A: nghe · S: chậm · 1–4: đánh giá",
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
      importModalSubtitle: "Chọn dấu phân cách và thứ tự cột, sau đó dán hoặc tải lên danh sách từ vựng.",
      step1Title: "Chọn dấu phân cách",
      step1Desc: "Chọn ký tự ngăn cách giữa các cột (Tab, Dấu phẩy, | hoặc tùy chỉnh) và giữa các thẻ.",
      step2Title: "Thêm hoặc sắp xếp cột",
      step2Desc: "Thêm cột Ví dụ hoặc Ví dụ tiếng Việt khi cần và sắp xếp cho khớp với danh sách của bạn.",
      step3Title: "Dán, xem trước và nhập",
      step3Desc: "Kiểm tra thẻ mẫu ở khung xem trước bên phải, sau đó bấm Nhập để thêm vào bộ thẻ.",
      copyPaste: "Sao chép / Dán",
      trySample: "Dùng mẫu thử",
      file: "Tải tệp",
      newDeckTitle: "Tên bộ thẻ mới",
      betweenTermDef: "Giữa từ và định nghĩa",
      betweenColumns: "Giữa các cột",
      columnOrderLabel: "Thứ tự cột",
      addColumnLabel: "Thêm cột",
      moreColumns: "Thêm",
      detectedFormatPrefix: "Phát hiện",
      columnsUnit: "cột",
      applyBtn: "Áp dụng",
      skipDuplicates: "Bỏ qua từ trùng",
      alreadyInDeck: "Đã có",
      duplicateBadge: "Trùng lặp",
      restoreSkipped: "Khôi phục",
      linesSkipped: "dòng bị bỏ qua",
      previewTruncatedNote: "Đang hiển thị {shown} thẻ đầu tiên trong tổng số {total} thẻ.",
      excludeCard: "Loại thẻ này",
      selectCards: "Chọn nhiều",
      doneSelecting: "Xong",
      selectAll: "Chọn tất cả",
      deselectAll: "Bỏ chọn",
      selectedCount: "đã chọn",
      copyToDeck: "Sao chép sang bộ khác",
      moveToDeck: "Chuyển sang bộ khác",
      deleteSelected: "Xóa",
      confirmBulkDelete: "Xóa các thẻ đã chọn? Tiến độ ôn tập của các thẻ này sẽ bị xóa.",
      chooseTargetDeck: "Bộ thẻ đích",
      noOtherDecks: "Hãy tạo thêm một bộ thẻ khác để sao chép hoặc chuyển thẻ.",
      bulkCopiedMsg: "Đã sao chép sang bộ thẻ đích.",
      bulkMovedMsg: "Đã chuyển sang bộ thẻ đích.",
      bulkDeletedMsg: "Đã xóa các thẻ đã chọn.",
      betweenTermExample: "Giữa từ và câu ví dụ",
      exampleSepNone: "Không / Cột thứ 3",
      pipeSep: "Gạch đứng (|)",
      autoDetectPosToggle: "Đọc nội dung trong (...) sau từ làm từ loại",
      importGuideToggle: "Hướng dẫn nhập",
      importFormatLabel: "Định dạng mỗi thẻ",
      includeExampleToggle: "Câu ví dụ",
      includeExampleViToggle: "Ví dụ tiếng Việt",
      exampleViDivider: "Giữa ví dụ tiếng Anh & tiếng Việt",
      customSepPlaceholder: "Tùy chỉnh",
      previewEmptyTitle: "Xem trước thẻ",
      previewEmptyDesc: "Dán hoặc gõ thẻ ở khung bên trái để xem trước từng thẻ ngay lập tức.",
      autoPosHint: "Gõ \"wood (danh từ)\" hoặc \"wood (noun)\" sẽ tự động điền Từ loại.",
      frontSide: "Mặt trước",
      collocationsLabel: "Cụm từ đi kèm",
      backSide: "Mặt sau",
      exampleLabel: "Ví dụ",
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
      createDeckModalSub: "Thêm thẻ thủ công hoặc nhập danh sách từ vựng hàng loạt.",
      deckTitle: "Tên bộ thẻ",
      topicTag: "Chủ đề",
      level: "Trình độ",
      description: "Mô tả",
      visibility: "Hiển thị",
      classroom: "Lớp học",
      shareWithClassroom: "Chia sẻ với lớp học",
      privateDeck: "Riêng tư",
      generalStudentsVisibility: "Học viên Giao tiếp",
      generalStudentsBadge: "Giao tiếp",
      directStudentVisibility: "Một học viên cụ thể",
      personalDeckBadge: "Cá nhân",
      shuffle: "Trộn thẻ",
      noCardsYet: "Bộ thẻ này chưa có từ vựng nào.",
      modeShadowing: "Luyện nói theo",
      modeShadowingDesc: "Nghe mẫu, tự ghi âm và so sánh giọng đọc.",
      shadowingWord: "Từ vựng",
      shadowingExample: "Câu ví dụ",
      shadowingStepListen: "Nghe phát âm mẫu",
      shadowingStepRecord: "Ghi âm giọng bạn",
      shadowingStepCompare: "Nghe lại & So sánh",
      shadowingRecord: "Ghi âm",
      shadowingReRecord: "Ghi lại",
      shadowingStop: "Dừng",
      shadowingMyVoice: "Giọng của tôi",
      shadowingCompareBoth: "Mẫu → Giọng tôi",
      shadowingCheckBtn: "Kiểm tra phát âm",
      shadowingChecking: "Đang kiểm tra...",
      shadowingHeardPrefix: "Nghe được",
      shadowingCheckUnavailable: "Tính năng kiểm tra phát âm hiện chưa khả dụng.",
      shadowingCheckFailed: "Không thể đánh giá phát âm. Vui lòng thử lại.",
      shadowingNoSpeechDetected: "Không nghe rõ lời nói — hãy thử nói gần micro hơn.",
      shadowingMicUnsupported: "Trình duyệt này không hỗ trợ ghi âm.",
      shadowingMicDenied: "Không có quyền dùng micro. Vui lòng bật quyền trong cài đặt trình duyệt.",
      modeAudioLoop: "Nghe tự động",
      modeAudioLoopDesc: "Tự động phát lặp lại giúp ôn từ rảnh tay khi di chuyển.",
      audioLoopPlay: "Bắt đầu nghe",
      audioLoopPause: "Tạm dừng",
      audioLoopRepeat: "Lặp lại",
      audioLoopPauseLabel: "Nghỉ nhớ nghĩa",
      audioLoopIncludeExample: "Đọc kèm câu ví dụ",
      audioLoopReady: "Sẵn sàng phát",
      audioLoopSpeakingTerm: "Đang đọc từ...",
      audioLoopRecallPause: "Nghỉ để tự nhớ...",
      audioLoopSpeakingExample: "Đang đọc câu ví dụ...",
      weeklyGoalTitle: "Mục tiêu tuần này",
      weeklyGoalDone: "Đã đạt mục tiêu!",
      weeklyGoalSaveError: "Không thể lưu mục tiêu tuần. Vui lòng thử lại.",
      editGoal: "Đổi mục tiêu",
      weeklyReviewsLabel: "Lượt ôn (7 ngày)",
      weeklyDaysLabel: "Ngày học (7 ngày)",
      weeklyReviewsTarget: "Lượt ôn / tuần",
      weeklyDaysTarget: "Ngày học / tuần",
      noDecksFound: "Không tìm thấy bộ thẻ nào",
      noDecksDesc:
        "Hãy tạo bộ thẻ đầu tiên hoặc nhập danh sách thẻ để bắt đầu học.",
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
      printAndExport: "In & Xuất",
      startLearningBtn: "Bắt đầu học",
      otherStudyModes: "Chế độ học khác",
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
      deleteCardConfirmTitle: "Xóa thẻ từ vựng?",
      deleteCardConfirmBody: "Thao tác này sẽ xóa thẻ và lịch sử ôn tập của thẻ khỏi bộ thẻ.",
      confirmDeleteDeck: "Xóa vĩnh viễn",
      deckSaved: "Đã lưu cài đặt bộ thẻ.",
      defaultDeckDesc: "Bộ thẻ từ vựng chọn lọc.",
      selectClassroomError: "Vui lòng chọn lớp học để chia sẻ bộ thẻ.",
      deckSettingsSaveError: "Không thể lưu cài đặt bộ thẻ.",
      deckDeleteError: "Không thể xóa bộ thẻ.",
      reviewSaveFailed: "Không thể lưu lượt ôn. Vui lòng thử lại.",
      undoFailed: "Không thể hoàn tác lượt ôn vừa rồi. Vui lòng thử lại.",
      sectionDisabledTitle: "{section} hiện đang tạm tắt",
      sectionDisabledBody: "Quản trị viên đã tạm thời tắt mục Từ vựng.",
      returnToDashboard: "Quay về Trang chủ →",
      printableFlashcardsTitle: "Thẻ từ vựng bản in",
      printableFlashcardsHint: "In hoặc lưu dưới dạng PDF, sau đó gấp theo đường giữa hoặc cắt theo nét đứt.",
      paperPreviewBadge: "Xem trước bản in",
      backToDeck: "Quay lại bộ thẻ",
      importedFlashcardsMsg: "Đã nhập {count} thẻ từ vựng!",
      cardSaveError: "Không thể lưu thẻ từ vựng. Vui lòng thử lại.",
      cardDeleteError: "Không thể xóa thẻ từ vựng. Vui lòng thử lại.",
      createDeckError: "Không thể tạo bộ thẻ.",
      selectCardAria: "Chọn",
      importFailedError: "Nhập thẻ thất bại.",
      importNetworkError: "Lỗi mạng khi nhập thẻ từ vựng.",
      newDeckTitlePh: "vd: Academic Word List — Tuần 3",
      moveColumnLeft: "Chuyển {col} sang trái",
      moveColumnRight: "Chuyển {col} sang phải",
      removeColumnAria: "Xóa {col}",
      noMatchingCardsError: "Không tìm thấy thẻ hợp lệ.",
      allCaughtUpTitle: "Bạn đã hoàn thành hết hôm nay!",
      allCaughtUpDueDesc: "Hiện không có thẻ nào đến hạn ôn tập. Hãy quay lại sau hoặc mở bộ thẻ để luyện thêm.",
      noHardWordsTitle: "Chưa có từ khó nào",
      noHardWordsDesc: "Làm tốt lắm! Bạn chưa có thẻ nào bị trả lời sai trong bộ thẻ này.",
      browseDecksBtn: "Xem các bộ thẻ",
      studyFullDeckBtn: "Học toàn bộ bộ thẻ",
      termPlaceholder: "VD: ubiquitous (adj)",
      posPlaceholder: "VD: noun, verb, adj",
      ipaUkLabel: "Phiên âm IPA (Anh-Anh)",
      ipaUsLabel: "Phiên âm IPA (Anh-Mỹ)",
      definitionPlaceholder: "Nhập nghĩa của từ...",
      examplePlaceholder: "VD: Smartphones are ubiquitous in classrooms.",
      scoreSaveFailed: "Không thể lưu điểm của bạn. Vui lòng thử lại.",
      fileReadError: "Không thể đọc tệp này. Vui lòng thử lại.",
    },
    ielts: {
      eyebrow: "Phòng luyện thi IELTS trên máy tính",
      title: "Luyện thi IELTS",
      subtitle:
        "Đề thi Học thuật & Tổng quát đầy đủ hoặc từng kỹ năng với thang điểm IELTS chuẩn, chế độ Thi và Luyện tập linh hoạt.",
      createMockTest: "Tạo đề thi thử",
      openTestLobby: "Vào phòng chờ thi",
      attemptHistory: "Lịch sử làm bài",
      editTestAudio: "Sửa đề & Âm thanh",
      minsUnit: "phút",
      skillUnitSingular: "kỹ năng",
      skillsUnit: "kỹ năng",
      singleSkillBadge: "1 kỹ năng",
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
      soundCheckTitle: "2. Kiểm tra Loa",
      micCheckTitle: "2. Kiểm tra Micro",
      playChime: "Phát thử âm",
      testMic: "Thử Micro",
      speakerPrompt: "Kiểm tra tai nghe hoặc loa",
      speakerReady: "Loa hoạt động tốt",
      micPrompt: "Kiểm tra micro phần Nói",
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
      showTranscript: "Hiện bản ghi lời thoại",
      hideTranscript: "Ẩn bản ghi lời thoại",
      playAudio: "Phát âm thanh",
      pauseAudio: "Tạm dừng",
      rewind5s: "Lùi 5 giây",
      forward5s: "Tua tới 5 giây",
      muteAudio: "Tắt tiếng",
      unmuteAudio: "Bật tiếng",
      seekAudioLabel: "Tiến độ âm thanh",
      writingChecklist: "Tự kiểm tra trước khi nộp",
      checkAnsweredParts: "Đã trả lời đủ các ý của đề bài",
      checkParagraphs: "Chia đoạn văn rõ ràng",
      checkSpelling: "Đã soát lại ngữ pháp và chính tả",
      targetWords: "từ mục tiêu",
      ieltsLockedTitle: "Mục này không khả dụng",
      ieltsLockedBody: "Mục này chỉ dành cho các lớp học có chương trình tương ứng. Trong lúc đó, bạn có thể xem bài tập và từ vựng của mình.",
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
      transcriptLabel: "Bản ghi lời thoại bài Nghe (tùy chọn, chỉ hiện ở chế độ Luyện tập)",
      transcriptPh: "Dán bản ghi lời thoại bài nghe để học viên đối chiếu khi luyện tập...",
      attachChartMap: "Đính kèm biểu đồ / bản đồ",
      passagePromptLabel: "Đoạn văn / Đề bài Viết / Thẻ gợi ý Nói",
      questionPromptPh: "Nội dung câu hỏi",
      answersPipePh: "Đáp án cách nhau bởi |",
      removeQuestionLabel: "Xóa câu hỏi",
      addQuestionLabel: "Thêm câu hỏi",
      importMockTestBtn: "Nhập đề thi",
      exportTestBtn: "Xuất đề",
      importModalTitle: "Nhập đề thi thử IELTS",
      importModalSubtitle: "Dán văn bản có cấu trúc hoặc JSON, hoặc sao chép mẫu lệnh AI để chuyển đổi từ tài liệu trong vài giây.",
      importTabPlainText: "Văn bản",
      copyAiPrompt: "Sao chép lệnh AI",
      aiPromptCopied: "Đã sao chép lệnh",
      trySampleBtn: "Dùng mẫu thử",
      uploadFileBtn: "Tải tệp",
      plainTextHint: "Dùng # Listening / # Reading / # Writing / # Speaking, ## Đoạn/Phần, câu hỏi đánh số và mục Answers: ở cuối.",
      jsonImportHint: "Dán toàn bộ đề hoặc từng kỹ năng. Bấm Sao chép lệnh AI để chuyển đổi đề thô nhanh chóng.",
      mergeSkillsOption: "Gộp kỹ năng",
      replaceAllOption: "Thay thế tất cả",
      importPreviewTitle: "Xem trước đề thi",
      importPreviewEmptyTitle: "Xem trước cấu trúc đề",
      importPreviewEmptyDesc: "Dán nội dung bên trái hoặc dùng mẫu thử để xem trước từng kỹ năng, bài đọc và số câu hỏi.",
      nothingPastedYet: "Chưa dán nội dung",
      answersMatchedLabel: "có đáp án",
      importParseError: "Không nhận diện được câu hỏi hợp lệ.",
      importingTestBtn: "Đang nhập...",
      importAndOpenBtn: "Nhập & mở trình sửa",
      loadIntoBuilderBtn: "Đưa vào trình tạo",
      importedIntoBuilderMsg: "Đã nạp vào trình tạo — hãy kiểm tra, đính kèm âm thanh hoặc hình ảnh rồi xuất bản",
      bulkPasteQuestionsBtn: "Dán hàng loạt",
      bulkPasteModalTitle: "Dán hàng loạt câu hỏi & đáp án",
      bulkDefaultTypeLabel: "Loại câu hỏi",
      bulkQuestionsLabel: "Danh sách câu hỏi (đánh số hoặc mỗi dòng một câu)",
      bulkAnswerKeyLabel: "Đáp án (không bắt buộc)",
      bulkPasteHint: "Dán câu hỏi đánh số và danh sách đáp án tương ứng.",
      replaceGroupBtn: "Thay thế nhóm",
      appendQuestionsBtn: "Thêm vào nhóm",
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
      markHighlight: "Tô sáng",
      markNote: "Ghi chú",
      markBookmark: "Đánh dấu",
      markAddVocab: "+ Từ vựng",
      markSaveNote: "Lưu ghi chú",
      markNotePlaceholder: "Viết ghi chú cho đoạn văn này...",
      markEditTitle: "Sửa đánh dấu",
      markMultiTitle: "{count} đánh dấu tại vùng chọn",
      markEditNotePlaceholder: "Thêm hoặc sửa ghi chú...",
      markEditNoteBtn: "Sửa ghi chú",
      markRemoveBookmark: "Bỏ đánh dấu",
      markAddBookmark: "Đánh dấu đoạn này",
      markRemove: "Xóa đánh dấu",
      drawerBookmarks: "Đánh dấu",
      drawerNotes: "Ghi chú",
      drawerPad: "Nháp",
      drawerScratchpadPh: "Ghi nhanh từ khóa, số liệu bài Nghe hoặc dàn ý bài Viết tại đây (lưu trên thiết bị)...",
      drawerBookmarksEmpty: "Chọn đoạn văn bất kỳ trong bài Đọc hoặc đề Viết rồi bấm Đánh dấu để ghim lại tại đây.",
      drawerNotesEmpty: "Chọn đoạn văn trong bài đọc để tô sáng hoặc gắn ghi chú.",
      drawerJump: "Tới",
      drawerGo: "Xem",
      drawerClose: "Đóng bảng",
      recPrep: "Chuẩn bị",
      recRecording: "Đang ghi âm",
      recPaused: "Tạm dừng",
      recUploading: "Đang tải bản ghi...",
      recSaved: "Đã lưu",
      recPrepHint: "Chuẩn bị {sec} giây",
      recResponseLimit: "Trả lời tối đa {sec} giây",
      recStartCueCard: "Bắt đầu chuẩn bị ({sec}s)",
      recRerecord: "Ghi lại",
      recRecordNow: "Ghi âm ngay",
      recSkipPrep: "Bỏ qua & Nói ngay",
      recResume: "Tiếp tục",
      recPause: "Tạm dừng",
      recStopSave: "Dừng & Lưu",
      recUploadAudio: "Tải âm thanh",
      recPreview: "Nghe lại",
      recRecordedFallback: "Bản ghi âm bài nói",
      recMicDenied: "Không thể truy cập micro. Hãy dùng nút Tải âm thanh thay thế.",
      recUploadFailed: "Không thể tải tệp âm thanh lên. Vui lòng thử lại.",
      recTooShort: "Bản ghi quá ngắn. Vui lòng nói thêm một chút trước khi dừng.",
      passageUnit: "Đoạn",
      taskUnit: "Task",
      partUnit: "Phần",
      questionUnit: "Câu hỏi",
      selectToMarkHint: "Bôi đen văn bản để tô sáng, ghi chú hoặc đánh dấu",
      recommendedTimePrefix: "Thời gian gợi ý",
      paragraphsUnit: "đoạn",
      charsUnit: "ký tự",
      bookmarksNotesTooltip: "Đánh dấu, Ghi chú & Giấy nháp",
      saveProgressTooltip: "Lưu tiến độ ngay",
      resizePanesTooltip: "Kéo để đổi độ rộng khung (nhấp đúp để đặt lại)",
      examBadge: "Thi thật",
      practiceBadge: "Luyện tập",
      lockedSectionSuffix: "đã khóa",
      audioVolumeLabel: "Âm lượng",
      toggleContrastLabel: "Đổi giao diện sáng/tối",
      notOpenYet: "Bài thi này chưa đến giờ mở.",
      deadlinePassed: "Đã quá hạn nộp cho bài thi này.",
      noModesEnabled: "Hiện chưa bật chế độ thi nào cho bài giao này.",
      unableToStart: "Không thể bắt đầu bài thi. Vui lòng thử lại.",
      titleRequiredError: "Vui lòng nhập tên đề thi.",
      saveTestFailed: "Không thể lưu đề thi. Vui lòng thử lại.",
      deleteTestTitle: "Xóa đề thi thử?",
      deleteTestBody: "Hành động này sẽ xóa vĩnh viễn đề thi, các bài đã giao và toàn bộ bài làm của học viên liên quan.",
      testFormatLabel: "Cấu trúc đề & Kỹ năng",
      testFormatHint: "Tạo đề thi thử đủ 4 kỹ năng, đề thi 1 kỹ năng hoặc kết hợp tùy chọn.",
      presetFullTest: "Đề đủ 4 kỹ năng",
      presetSingleSkill: "Chỉ {skill}",
      listeningAudioModeLabel: "Chế độ âm thanh bài Nghe",
      audioModeSingle: "1 tệp cho cả bài",
      audioModePerSection: "Riêng từng phần",
      audioModeSingleHint: "Tải lên một tệp âm thanh liền mạch dùng chung cho toàn bộ bài Nghe.",
      audioModePerSectionHint: "Tải lên tệp âm thanh riêng cho từng phần Nghe bên dưới.",
      uploadSectionAudioLabel: "Tải âm thanh phần này",
      removeAudioLabel: "Xóa âm thanh",
      sectionsWithAudioUnit: "phần có âm thanh",
      playSectionAudio: "Phát âm thanh phần này",
      assignNeedOneModeError: "Cần bật ít nhất một chế độ (Thi thật hoặc Luyện tập).",
      assignModesLabel: "Chế độ cho phép",
      assignMaxAttemptsLabel: "Số lượt làm tối đa",
      assignShowAnswerKeyLabel: "Hiển thị đáp án sau khi nộp bài",
      duplicateTestBtn: "Nhân bản",
      duplicateTestError: "Không thể nhân bản đề thi này. Vui lòng thử lại.",
      filterFullTests: "Đề đầy đủ",
      inProgressBannerTitle: "Bài thi đang làm dở",
      continueAttemptBtn: "Làm tiếp",
      searchTestsPh: "Tìm đề thi theo tên...",
      allModulesOption: "Tất cả dạng đề",
      statusFilterLabel: "Trạng thái",
      allStatusesOption: "Tất cả trạng thái",
      publishedBadge: "Đã xuất bản",
      draftBadge: "Bản nháp",
      noMatchingTests: "Không có đề thi nào khớp bộ lọc hiện tại.",
      clearFiltersBtn: "Xóa bộ lọc",
      bestBandLabel: "Cao nhất",
      latestBandLabel: "Gần nhất",
      attemptsLeftLabel: "Còn {n} lượt",
      noAttemptsLeftLabel: "Hết lượt làm bài",
      unsavedChangesBadge: "Chưa lưu thay đổi",
      textSizeLabel: "Cỡ chữ",
      moreActionsLabel: "Thêm thao tác",
      saveDraftBtn: "Lưu nháp",
      autoNumberBtn: "Đánh số tự động",
      consolidatePartsBtn: "Gộp các phần",
      mergeWithPrevBtn: "Gộp vào nhóm phía trên",
      mergeWithPrevShort: "Gộp lên",
      moveUpLabel: "Di chuyển lên",
      moveDownLabel: "Di chuyển xuống",
      minWordsLabel: "Số từ tối thiểu",
      recommendedMinsLabel: "Thời gian gợi ý (phút)",
      prepSecLabel: "Chuẩn bị (giây)",
      talkSecLabel: "Thời gian nói (giây)",
      explanationPh: "Giải thích đáp án (không bắt buộc, hiển thị khi xem lại)...",
      explanationLabel: "Giải thích",
      saveAndExitBtn: "Lưu & Thoát",
      saveAndExitTooltip: "Lưu tiến độ và quay lại phòng chờ thi",
      sectionTimeUpMsg: "Đã hết thời gian gợi ý cho phần {skill}.",
      moveToSkillBtn: "Chuyển sang {skill}",
      diagramMapTab: "Sơ đồ / Bản đồ",
      listeningNotesTab: "Phiếu ghi chú",
      listeningNotesPromptLabel: "Nội dung phiếu ghi chú / Bảng / Ngữ cảnh Nghe (hiển thị cho học viên)",
      prevPartBtn: "Trước",
      nextPartBtn: "Tiếp",
      compactViewBtn: "Xem gọn",
      detailedViewBtn: "Xem chi tiết",
      practiceAgainBtn: "Làm lại đề này",
      deleteTestError: "Không thể xóa đề thi thử này. Vui lòng thử lại.",
      uploadFailed: "Tải tệp lên thất bại. Vui lòng thử lại.",
      audioLoadError: "Không thể phát tệp âm thanh này. Vui lòng kiểm tra kết nối và thử lại.",
      micPermissionDenied: "Không có quyền truy cập micro. Vui lòng kiểm tra quyền trong trình duyệt.",
      groupInstructionsLabel: "Hướng dẫn nhóm câu hỏi",
      groupInstructionsPh: "VD: Chọn một đáp án đúng A, B hoặc C.",
      optionsLabel: "Các lựa chọn đáp án",
      addOptionBtn: "Thêm lựa chọn",
      optionLabelPh: "Nội dung lựa chọn",
      maxWordsLabel: "Số từ tối đa",
      objectiveReviewTitle: "Đáp án bài Nghe & Đọc",
      youPrefix: "Bạn chọn",
      keyPrefix: "Đáp án",
      adjustedShort: "đã điều chỉnh",
      resumeExam: "Tiếp tục bài thi",
      resumePractice: "Tiếp tục luyện tập",
      optionsValidationError: "Câu hỏi trắc nghiệm và nối cần ít nhất 2 lựa chọn có nội dung và mã không trùng nhau.",
      qTypeSingleChoice: "Chọn một đáp án",
      qTypeMultipleChoice: "Chọn nhiều đáp án",
      qTypeTfng: "True / False / Not Given",
      qTypeYnng: "Yes / No / Not Given",
      qTypeMatchingHeadings: "Nối tiêu đề",
      qTypeMatchingInfo: "Nối thông tin",
      qTypeFillBlank: "Điền vào chỗ trống",
      qTypeShortAnswer: "Trả lời ngắn",
      qTypeSentenceCompletion: "Hoàn thành câu",
      qTypeSummaryCompletion: "Hoàn thành tóm tắt",
      qTypeTableCompletion: "Hoàn thành bảng",
      qTypeDiagramLabel: "Ghi nhãn sơ đồ",
      qTypeFreeWriting: "Viết luận",
      qTypeSpeakingAudio: "Ghi âm bài nói",
      backToLibrary: "Quay lại Luyện thi IELTS",
      attemptsExhaustedMsg: "Bạn đã dùng hết số lượt làm bài cho phép cho bài giao này.",
      examModeNoListeningDesc: "Mô phỏng bấm giờ theo đúng cấu trúc bài thi thật.",
      practiceModeNoListeningDesc: "Luyện tập thoải mái và xem đáp án ngay sau khi nộp bài.",
      otherPartPlayingHint: "Đợi phần âm thanh đang phát kết thúc trước khi phát phần khác.",
      speakingStillRecordingWarning: "Một bản ghi âm Nói vẫn đang ghi hoặc đang tải lên. Vui lòng dừng và đợi tải xong trước khi nộp.",
      titleMinLengthError: "Tiêu đề đề thi cần ít nhất 3 ký tự.",
      copyFailedError: "Không thể sao chép vào khay nhớ tạm.",
      noMatchingItemsFilter: "Không có câu hỏi nào khớp với bộ lọc này.",
      alreadyAssignedToLabel: "Đã giao cho",
      multipleInProgressMsg: "lượt làm đang dang dở",
      openLobbyToResume: "Chọn lượt làm",
      stepSetupTitle: "Thông tin đề thi & Kỹ năng",
      stepContentTitle: "Các phần thi & Câu hỏi",
      editDetailsBtn: "Chỉnh sửa thông tin",
      hideDetailsBtn: "Thu gọn",
      selectAllSkillsBtn: "Chọn đủ 4 kỹ năng",
      onlyThisSkillBtn: "Chỉ chọn",
      transcriptToggleLabel: "Bản ghi lời thoại bài nghe (tùy chọn)",
      transcriptAddedBadge: "Đã nhập",
      transcriptAudioSelectLabel: "Chọn tệp âm thanh cho bản ghi lời thoại",
      transcriptPlainTextOption: "Văn bản thuần (tự dán)",
      transcriptAllCombinedOption: "Văn bản thuần (tất cả phần)",
      generateAllTranscriptsBtn: "Tạo tất cả",
      duplicateQuestionLabel: "Nhân bản câu hỏi",
      collapsePartLabel: "Thu gọn phần",
      expandPartLabel: "Mở rộng phần",
      questionPromptLabel: "Nội dung câu hỏi",
      acceptedAnswersLabel: "Đáp án đúng",
      uploadingFileLabel: "Đang tải lên...",
      writingPromptLabel: "Đề bài Viết",
      speakingCueCardLabel: "Thẻ gợi ý / Đề Nói",
      readingPassageLabel: "Đoạn văn đọc hiểu",
      itemUnitSingular: "câu",
      minUnitSingular: "phút",
      questionTypeAriaLabel: "Loại câu hỏi {n}",
      noMatchingTestsDesc: "Hãy thử thay đổi từ khóa tìm kiếm hoặc xóa các bộ lọc đang chọn.",
      loadingExam: "Đang tải bài thi IELTS...",
      examErrorDesc: "Một lỗi ngoài ý muốn đã làm gián đoạn màn hình thi. Các câu trả lời đã lưu của bạn vẫn an toàn.",
      backToIelts: "Quay lại luyện thi IELTS",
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
      allStudents: "Tất cả học viên",
      specificClassroom: "Lớp học cụ thể",
      generalStudentsVisibility: "Học viên Giao tiếp",
      sharedWithGeneral: "Học viên Giao tiếp",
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
      preview: "Xem",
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
      uploadFailed: "Không thể tải tài liệu lên. Vui lòng thử lại.",
      networkUploadError: "Lỗi kết nối khi tải lên. Vui lòng thử lại.",
      deleteError: "Không thể xóa tài liệu. Vui lòng thử lại.",
      updateError: "Không thể cập nhật tài liệu. Vui lòng thử lại.",
      shareError: "Không thể đăng tài liệu lên lớp học. Vui lòng thử lại.",
      optimizeMediaLabel: "Tối ưu ảnh/video trước khi tải lên",
      optimizeMediaHint: "Tự động giảm dung lượng ảnh và video để tải lên nhanh hơn và phát mượt hơn.",
      optimizingMedia: "Đang tối ưu tệp...",
      uploadSuccessOptimized: "Đã tải lên tài liệu (tối ưu từ {from} xuống {to}).",
      uploadCancelled: "Đã hủy tải lên.",
      cancelUpload: "Hủy tải lên",
      preparingPreview: "Đang tải tài liệu...",
      pageOfLabel: "Trang {page} / {total}",
      singlePageMode: "Từng trang",
      scrollAllMode: "Cuộn trang",
      zoomInLabel: "Phóng to",
      zoomOutLabel: "Thu nhỏ",
      fitWidthLabel: "Vừa khung",
      fullscreenLabel: "Toàn màn hình",
      exitFullscreenLabel: "Thoát toàn màn hình",
      prevPageLabel: "Trang trước",
      nextPageLabel: "Trang sau",
      clickToZoomLabel: "Bấm để phóng to",
      previewErrorFallback: "Hiện không thể hiển thị bản xem trước trực tiếp. Hãy tải tệp về để xem.",
      previewWorksheetBtn: "Xem trước phiếu bài tập",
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
      displayNameLabel: "Tên hiển thị",
      displayNamePlaceholder: "Nhập họ và tên của bạn",
      nameRequiredError: "Tên hiển thị phải từ 2 đến 80 ký tự.",
      bioLabel: "Giới thiệu bản thân",
      bioPlaceholder: "Viết vài dòng giới thiệu hoặc mục tiêu học tiếng Anh của bạn...",
      bioPlaceholderStaff: "Viết vài dòng giới thiệu về kinh nghiệm giảng dạy hoặc lịch hỗ trợ...",
      noBioYet: "Chưa có lời giới thiệu.",
      saveBio: "Lưu hồ sơ",
      bioSaved: "Đã cập nhật hồ sơ!",
      joinedOn: "Tham gia",
      enrolledIn: "Lớp học",
      overallProgress: "Tiến độ tổng quan",
      bestOverallBand: "Điểm cao nhất",
      mockExams: "Bài thi thử đã hoàn thành",
      vocabMastered: "Từ đã thuộc",
      gradedExercises: "Bài tập đã hoàn thành",
      bandTrajectory: "Biểu đồ tiến bộ điểm",
      skillBalance: "Điểm trung bình kỹ năng",
      vocabActivity: "Hoạt động học từ vựng",
      recentExams: "Lịch sử thi thử",
      noExamsYet: "Chưa có bài thi thử nào.",
      recentExercises: "Bài tập đã hoàn thành",
      noExercisesYet: "Chưa có bài tập nào hoàn thành.",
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
      manageClassroomsInAdmin: "Quản lý tất cả lớp học trong Bảng Quản Trị",
      noChartData: "Hoàn thành một bài thi thử IELTS để xem biểu đồ tiến độ.",
      testLabel: "Đề",
      targetBandLabel: "Mục tiêu điểm",
      targetBandPlaceholder: "Chọn mục tiêu",
      saveGoal: "Lưu mục tiêu",
      goalSaved: "Đã cập nhật mục tiêu điểm!",
      goalGap: "còn thiếu {gap}",
      goalReached: "Đã đạt mục tiêu!",
      assignedTeacher: "Giáo viên phụ trách",
      teacherCodeLabel: "Mã giáo viên",
      averageScore: "Điểm trung bình",
      currentStreak: "Chuỗi ngày học",
      removeAvatarError: "Không thể xóa ảnh đại diện. Vui lòng thử lại.",
      regenerateCodeError: "Không thể tạo mã giáo viên mới. Vui lòng thử lại.",
      teacherNotesTitle: "Ghi chú của giáo viên",
      teacherNotesPrivate: "Chỉ giáo viên nhìn thấy",
      teacherNotesPlaceholder: "Ghi chú riêng về tiến độ, điểm mạnh hoặc kỹ năng học viên cần tập trung...",
      addNoteBtn: "Thêm ghi chú",
      addingNote: "Đang lưu...",
      noNotesYet: "Chưa có ghi chú nào. Thêm ghi chú riêng để theo dõi quá trình học của học viên.",
      noteSaved: "Đã thêm ghi chú.",
      noteUpdated: "Đã cập nhật ghi chú.",
      noteDeleted: "Đã xóa ghi chú.",
      noteError: "Không thể lưu ghi chú. Vui lòng thử lại.",
      editedLabel: "đã sửa",
      deleteNoteConfirm: "Xóa ghi chú này?",
      studentMissedWordsSub: "Những từ học viên hay nhầm nhất trong các lượt ôn gần đây.",
      securityTitle: "Bảo mật tài khoản",
      securitySub: "Cập nhật mật khẩu để bảo vệ tài khoản của bạn.",
      changePasswordBtn: "Đổi mật khẩu",
      currentPasswordLabel: "Mật khẩu hiện tại",
      newPasswordLabel: "Mật khẩu mới",
      confirmPasswordLabel: "Nhập lại mật khẩu mới",
      signOutOtherDevices: "Đăng xuất khỏi các thiết bị khác",
      updatePasswordBtn: "Cập nhật mật khẩu",
      passwordMismatch: "Mật khẩu mới nhập lại không khớp.",
      passwordChanged: "Đã đổi mật khẩu thành công!",
      passwordChangeError: "Không thể đổi mật khẩu. Vui lòng thử lại.",
      errorInvalidName: "Vui lòng nhập tên hiển thị hợp lệ (ít nhất 2 ký tự).",
      errorInvalidInput: "Thông tin hồ sơ chưa hợp lệ. Vui lòng kiểm tra lại.",
      errorUpdateFailed: "Không thể lưu thay đổi hồ sơ. Vui lòng thử lại.",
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
      assignModalTitle: "Giao bài tập",
      assignScopeLabel: "Đối tượng giao bài",
      scopeClassroom: "Lớp học cụ thể",
      scopeGeneralStudents: "Học viên Giao tiếp",
      scopeDirectStudent: "Một học viên cụ thể",
      selectStudentLabel: "Học viên",
      noGeneralStudentsOption: "Chưa có học viên Giao tiếp nào",
      assignNowBtn: "Giao bài tập",
      assignSuccess: "Đã giao bài tập!",
      deleteConfirmTitle: "Xóa bài tập?",
      deleteConfirmBody: "Hành động này sẽ xóa vĩnh viễn bài tập này, các lượt giao bài và bài nộp của học viên.",
      deleteError: "Không thể xóa bài tập này. Vui lòng thử lại.",
      questionsUnit: "câu",
      assignedUnit: "lượt giao",
      worksheet: "Phiếu bài",
      kindAssignment: "Bài tập",
      kindExam: "Bài kiểm tra",
      kindLabel: "Loại",
      skillFilterLabel: "Kỹ năng",
      skillGrammar: "Ngữ pháp",
      skillVocabulary: "Từ vựng",
      skillMixed: "Tổng hợp",
      studentTitle: "Bài tập & Kiểm tra",
      studentSubtitle: "Tất cả bài tập, bài luyện và đề kiểm tra được giáo viên hoặc lớp học giao.",
      studentEmptyTitle: "Chưa có bài tập hay bài kiểm tra nào",
      studentEmptyDesc: "Khi giáo viên giao bài cho bạn hoặc lớp học, danh sách sẽ xuất hiện tại đây.",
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
      acceptedAnswersPh: "vd: A hoặc analyse|analyze",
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
      newAttemptAction: "Làm lượt mới",
      explanationOptional: "Giải thích (không bắt buộc)",
      activeDirectTitle: "Bài tập 1-1 đang giao",
      activeDirectSub: "Các bài tập đã giao cho học viên Giao tiếp hoặc từng học viên riêng lẻ.",
      assignedBadge: "Đã giao",
      filterCompleted: "Đã nộp",
      overdueBadge: "Quá hạn",
      saveDraftBtn: "Lưu bản nháp",
      saveAndPublishBtn: "Lưu & Xuất bản",
      hasSubmissionsWarning: "Học viên đã nộp bài cho bài tập này. Chỉnh sửa đề bài hoặc xóa câu hỏi có thể ảnh hưởng đến dữ liệu bài đã nộp.",
      promptRequiredError: "Mỗi câu hỏi cần có nội dung đề bài.",
      vietnameseGroupPrefix: "Phần",
      useVietnamesePrefixBtn: "Đổi thành \"Phần {n}\"",
      multiChoiceAndHint: "Ngăn cách các đáp án bắt buộc bằng dấu | (học viên phải chọn đủ, vd: A|C).",
      addOptionBtn: "Thêm phương án",
      uploadingLabel: "Đang tải lên...",
      qTypeFileUpload: "Tải tệp lên",
      removeFileLabel: "Xóa tệp",
      closedBadge: "Đã đóng",
      timeLimitShort: "Giới hạn",
      revisionBannerTitle: "Giáo viên yêu cầu chỉnh sửa bài làm",
      submitConfirmTitle: "Nộp bài tập?",
      submitConfirmAllAnswered: "Bạn đã trả lời tất cả câu hỏi. Sẵn sàng nộp bài?",
      submitConfirmUnanswered: "Vẫn còn câu hỏi chưa trả lời. Bạn có chắc muốn nộp bài?",
      submitExpiredBtn: "Nộp các câu trả lời đã lưu",
      timedGateTitle: "Sẵn sàng bắt đầu bài tập tính giờ?",
      timedGateDesc: "Khi bạn bắt đầu, đồng hồ đếm ngược sẽ chạy liên tục cho đến khi bạn nộp bài hoặc hết giờ. Hãy chuẩn bị sẵn sàng trước khi tiếp tục.",
      timedGateStartBtn: "Bắt đầu làm bài",
      timedGateStarting: "Đang bắt đầu...",
      timedGateStartError: "Hiện không thể bắt đầu bài tập này. Vui lòng thử lại.",
      timedGateQuestionsLabel: "Số câu hỏi",
      pointsUnitShort: "điểm",
      pointUnitSingular: "điểm",
      timeLimitMinLabel: "Giới hạn thời gian (phút, tùy chọn)",
      allowLateLabel: "Cho phép nộp trễ",
      instructionsOptionalLabel: "Hướng dẫn riêng cho bài giao (tùy chọn)",
      viewGradingLink: "Chấm bài",
      duplicateError: "Không thể nhân bản bài tập. Vui lòng thử lại.",
      previousAttemptsLabel: "Các lượt làm trước",
      attemptShort: "Lần",
      assignError: "Không thể giao bài tập. Vui lòng thử lại.",
      saveError: "Lưu bài tập thất bại. Vui lòng thử lại.",
      questionTypeAria: "Loại câu hỏi {num}",
      optionKeyAria: "Mã phương án {num}",
      explanationPh: "Giải thích hiển thị sau khi chấm (không bắt buộc)",
      wordUnitSingular: "từ",
    },
    grading: {
      eyebrow: "Không gian chấm bài",
      title: "Hàng chờ chấm",
      subtitle: "Lọc, tìm kiếm và chấm bài viết, bản ghi Nói và bài thi thử IELTS.",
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
      overrideHintPrefix: "Bấm ✓ hoặc ✗ để điều chỉnh điểm câu hỏi. Điểm tổng được cập nhật ngay bên trên.",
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
      examinerSummaryPh: "Đưa ra các bước hành động cụ thể giúp học viên đạt mức điểm mục tiêu...",
      provisionalLabel: "Tạm tính",
      overallBandLabel: "Điểm tổng",
      manualScoreLabel: "Điểm chấm thủ công",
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
      attachedFileLabel: "Tệp học viên đính kèm",
      uploadFailed: "Tải lên thất bại",
      saveGradeFailed: "Lưu điểm thất bại",
      manualScoreRequiredError: "Vui lòng nhập điểm chấm thủ công hoặc thang tiêu chí trước khi công bố.",
      task1ChartAlt: "Biểu đồ tham khảo Task 1",
      resetAttemptBtn: "Đặt lại lượt làm",
      resetAttemptConfirmTitle: "Đặt lại lượt làm bài này?",
      resetAttemptConfirmBody: "Thao tác này sẽ xóa vĩnh viễn lượt làm hoặc bài nộp này để học viên có thể làm lại từ đầu. Không thể hoàn tác.",
      resetAttemptError: "Không thể đặt lại lượt làm bài. Vui lòng thử lại.",
      maxLabel: "Tối đa",
      clearOverrideTitle: "Xóa điều chỉnh thủ công",
      clearOverrideBtn: "Đặt lại",
      removeAnnotatedFile: "Xóa tệp đã đính kèm",
      revisionActionDraft: "Lưu bản nháp",
      revisionActionPublished: "Công bố điểm",
      revisionActionRevision: "Yêu cầu sửa lại",
      kindFilterLabel: "Lọc theo loại",
      scoreThisTaskLabel: "Tính vào điểm Band",
      notAttemptedByStudent: "Học viên chưa làm phần này — không tính vào điểm Band trừ khi bật.",
      annotationCategoryAria: "Phân loại nhận xét",
      annotationSeverityAria: "Mức độ lỗi",
      emptyQueueDesc: "Không có bài nộp nào khớp bộ lọc hiện tại. Bài làm mới của học viên sẽ tự động xuất hiện tại đây.",
      gradedCapNotice: "Đang hiển thị {shown} bài đã chấm mới nhất trên tổng số {total} bài.",
      markBlankBandZero: "Đánh dấu bỏ trống (Band 0)",
      blankTaskMarkedBadge: "Đã đánh dấu bỏ trống (Band 0)",
      manualScoreBoundsError: "Điểm chấm thủ công phải nằm trong khoảng từ 0 đến {max}.",
      speakingTranscriptTitle: "Bản ghi bài nói",
      generateSpeakingTranscript: "Tạo bản ghi",
      regenerateTranscript: "Tạo lại bản ghi",
      transcribingAudio: "Đang chuyển lời nói thành văn bản...",
      clickWordToSeekHint: "Nhấn vào bất kỳ từ nào để tua tới đúng giây đó và trích dẫn vào ghi chú.",
      clickWordToJumpHint: "Nhấn vào bất kỳ từ nào để nghe lại đúng khoảnh khắc đó.",
      selectedQuoteLabel: "Đang trích dẫn",
      clearQuote: "Bỏ trích dẫn",
      fluencyWpm: "Tốc độ nói",
      wpmUnit: "từ/phút",
      fluencyWords: "Số từ đã nói",
      fluencyUniquePct: "từ khác nhau",
      fluencyLongPauses: "Quãng ngưng dài",
      fluencyFillers: "Từ đệm",
      paceSlow: "Chậm",
      paceSteady: "Ổn định",
      paceFast: "Nhanh",
      maxPausePrefix: "tối đa",
      noFillersDetected: "Không phát hiện",
      showTranscript: "Hiện bản ghi",
      hideTranscript: "Ẩn bản ghi",
    },
    progress: {
      eyebrow: "Phân tích cá nhân",
      title: "Tiến độ học tập",
      subtitle: "Theo dõi biểu đồ điểm IELTS, cân bằng 4 kỹ năng và bài tập đã hoàn thành.",
      generalSubtitle: "Theo dõi bài tập đã hoàn thành, tiến độ từ vựng và chuỗi ngày học tập của bạn.",
      bestOverallBand: "Điểm cao nhất",
      completedMockExams: "Đề thi thử đã hoàn thành",
      gradedExercises: "Bài tập đã hoàn thành",
      averageScoreLabel: "Điểm bài tập trung bình",
      vocabMasteredLabel: "Từ đã thuộc",
      studyStreakLabel: "Chuỗi ngày học",
      recentGradedExercises: "Bài tập đã hoàn thành gần đây",
      bandTrajectory: "Biểu đồ tiến bộ điểm",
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
      tabTuition: "Phiếu học phí",
      tabAudit: "Nhật ký",
      tuitionTitle: "Tạo phiếu báo học phí",
      tuitionSubtitle: "Lập phiếu báo học phí theo tháng, tính giờ học và ưu đãi, tạo mã QR chuyển khoản và xuất ảnh PNG hoặc PDF.",
      openFullView: "Toàn màn hình",
      openNewTab: "Mở tab mới",
      backToAdmin: "Quay lại Bảng quản trị",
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
      defaultVoiceLabel: "Giọng phát âm mặc định",
      usEnglish: "Anh - Mỹ (US)",
      ukEnglish: "Anh - Anh (UK)",
      maxUploadLabel: "Giới hạn tải tệp",
      bandTableTitle: "Bảng quy đổi điểm IELTS",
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
      sectionNamesCrossLocaleNote: "Các nhãn mặc định sẽ tự động hiển thị theo ngôn ngữ người dùng. Nếu bạn nhập tên tùy chỉnh, tên đó sẽ áp dụng chung cho cả tiếng Anh và tiếng Việt.",
      restoreDefaultLabels: "Khôi phục tên mặc định",
      saveSectionNames: "Lưu tên mục",
      sidebarPreview: "Xem trước thanh bên",
      accessTogglesTitle: "Quyền truy cập & Tính năng",
      allowSelfReg: "Cho phép học viên tự đăng ký",
      enableJoinNewClasses: "Bật mã tham gia cho lớp học mới",
      enableVocabToggle: "Bật mục Từ vựng",
      enablePracticeToggle: "Bật chế độ Luyện tập IELTS (không bấm giờ)",
      enableNotesToggle: "Bật ngăn Ghi chú & Đánh dấu khi thi",
      enableTranscriptionToggle: "Bật tạo bản ghi lời thoại theo yêu cầu",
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
      classRequestsTitle: "Yêu cầu lớp học chờ duyệt",
      classRequestsSub: "Phê duyệt hoặc từ chối yêu cầu tham gia và chuyển lớp của học viên.",
      noClassRequests: "Hiện không có yêu cầu lớp học nào đang chờ duyệt.",
      teacherCodeCol: "Mã giáo viên",
      regenerateTeacherCode: "Đổi mã",
      editUser: "Sửa",
      editUserTitle: "Chỉnh sửa người dùng",
      saveUser: "Lưu thay đổi",
      userUpdatedFor: "Đã cập nhật tài khoản",
      updateUserFailed: "Không thể cập nhật người dùng",
      assignedTeacherField: "Giáo viên phụ trách (1-1)",
      noAssignedTeacher: "Không có",
      studentClassroomField: "Lớp học",
      noClassroomOneOnOne: "Không thuộc lớp (Học 1-1)",
      enableIeltsOneOnOneLabel: "Bật chế độ IELTS (1-1)",
      enableIeltsOneOnOneHint: "Cho phép học viên 1-1 truy cập Luyện thi IELTS mà không cần vào lớp IELTS.",
      ieltsIncludedByClassHint: "Học viên đã có quyền IELTS từ lớp IELTS đang học.",
      classroomTeacherUpdatedMsg: "Đã phân công lại giáo viên cho lớp học.",
      updateClassroomFailed: "Không thể cập nhật lớp học",
      deleteUser: "Xóa",
      deleteUserTitle: "Xóa tài khoản người dùng?",
      deleteUserBodyStudent: "Thao tác này sẽ xóa vĩnh viễn tài khoản học viên cùng bài nộp, tiến độ từ vựng và đăng ký lớp học. Không thể hoàn tác.",
      deleteUserBodyStaff: "Thao tác này sẽ xóa vĩnh viễn tài khoản này. Các lớp học, bài tập hoặc đề thi do họ tạo sẽ được giữ lại và chuyển cho tài khoản quản trị của bạn.",
      confirmDeleteUser: "Xóa vĩnh viễn",
      userDeletedMsg: "Đã xóa tài khoản",
      deleteUserFailed: "Không thể xóa người dùng",
      searchUsersPlaceholder: "Tìm theo tên hoặc email...",
      classroomDeletedMsg: "Đã xóa vĩnh viễn lớp học.",
      emailSectionTitle: "Email & Xác nhận tài khoản",
      smtpConfiguredBadge: "Đã kết nối email",
      smtpNotConfiguredBadge: "Chưa cấu hình email",
      emailVerificationModeLabel: "Xác nhận email học viên",
      emailVerificationModeHint: "Áp dụng cho học viên đăng ký mới khi máy chủ đã cấu hình gửi email.",
      emailVerifyOff: "Tắt — không bắt buộc",
      emailVerifySoft: "Nhắc nhở — vẫn vào học ngay",
      emailVerifyStrict: "Bắt buộc — xác nhận trước khi vào",
      smtpSenderInfo: "Đang gửi từ {from} qua {host}.",
      smtpNotConfiguredHint: "Cấu hình SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS và EMAIL_FROM trong tệp môi trường trên máy chủ để bật email xác nhận và khôi phục mật khẩu.",
      testEmailRecipientLabel: "Gửi email kiểm tra tới",
      sendTestEmailBtn: "Gửi email kiểm tra",
      testEmailSentMsg: "Đã gửi email kiểm tra tới {email}.",
      testEmailFailed: "Không thể gửi email kiểm tra.",
      emailTemplatesTitle: "Mẫu email",
      emailTemplatesSub: "Tùy chỉnh nội dung email xác nhận và khôi phục mật khẩu bằng tiếng Anh và tiếng Việt.",
      templateVerifyTab: "Xác nhận email",
      templateResetTab: "Đặt lại mật khẩu",
      insertVariableLabel: "Chèn biến",
      emailFieldSubject: "Tiêu đề email",
      emailFieldTitle: "Tiêu đề chính",
      emailFieldButton: "Nhãn nút bấm",
      emailFieldBody: "Nội dung tin nhắn",
      emailFieldExpiry: "Ghi chú thời hạn",
      emailFieldFooter: "Chân trang",
      resetTemplateBtn: "Khôi phục mặc định",
      saveEmailTemplatesBtn: "Lưu mẫu email",
      emailPreviewLabel: "Xem trước email",
      driveStorageStatLabel: "Lưu trữ Google Drive",
      driveSectionTitle: "Lưu trữ đám mây Google Drive",
      driveSectionSub: "Tự động chuyển video và tài liệu dung lượng lớn sang các thư mục chỉ định trên Google Drive cá nhân mà vẫn giữ quyền truy cập riêng tư trong hệ thống.",
      driveConnectedBadge: "Đã kết nối Google Drive",
      drivePausedBadge: "Đã kết nối (Tạm tắt)",
      driveNotConnectedBadge: "Chưa kết nối",
      driveEnvManagedBadge: "Cấu hình qua biến máy chủ",
      driveEnabledLabel: "Bật lưu trữ Google Drive cho video & tài liệu lớn",
      driveClientIdLabel: "OAuth Client ID",
      driveClientSecretLabel: "OAuth Client Secret",
      driveClientSecretPlaceholder: "Dán Google OAuth Client Secret của bạn",
      driveClientSecretSavedPlaceholder: "Đã lưu — để trống nếu giữ nguyên secret hiện tại",
      driveVideosFolderLabel: "ID hoặc đường dẫn thư mục Video",
      driveVideosFolderHint: "Dán liên kết thư mục hoặc ID thư mục Google Drive dùng để lưu video dung lượng lớn.",
      driveDocumentsFolderLabel: "ID hoặc đường dẫn thư mục Tài liệu",
      driveDocumentsFolderHint: "Dán liên kết thư mục hoặc ID thư mục Google Drive dùng để lưu tài liệu dung lượng lớn.",
      driveThresholdLabel: "Ngưỡng chuyển lên Drive (MB)",
      driveThresholdHint: "Các tệp lớn hơn mức này (mặc định: 30 MB) sẽ lưu trên Google Drive; tệp nhỏ hơn lưu tại máy chủ.",
      driveMaxSizeLabel: "Dung lượng tối đa trên Drive (MB)",
      driveMaxSizeHint: "Giới hạn tối đa cho mỗi tệp tải lên Google Drive (10–500 MB, mặc định: 300 MB).",
      driveCallbackUrlLabel: "Authorized Redirect URI",
      driveCallbackUrlHint: "Thêm chính xác địa chỉ này vào mục Authorized redirect URIs trong Google Cloud OAuth Client.",
      driveCopyUrl: "Sao chép",
      driveCopiedUrl: "Đã chép",
      driveConnectedAccount: "Tài khoản đã kết nối",
      driveSaveBtn: "Lưu cấu hình Drive",
      driveConnectBtn: "Kết nối Google Drive",
      driveReconnectBtn: "Kết nối lại",
      driveTestBtn: "Kiểm tra kết nối",
      driveDisconnectBtn: "Ngắt kết nối",
      driveSetupGuideTitle: "Hướng dẫn thiết lập nhanh (Tài khoản Google cá nhân)",
      driveSetupStep1: "Trong Google Cloud Console, bật Google Drive API và tạo thông tin xác thực OAuth 2.0 loại Web Application.",
      driveSetupStep2: "Thêm Authorized Redirect URI phía trên vào OAuth Client và chuyển màn hình đồng ý (OAuth consent screen) sang trạng thái Production để refresh token không hết hạn sau 7 ngày.",
      driveSetupStep3: "Tạo hai thư mục trên Google Drive (ví dụ: LMS Videos và LMS Documents), sau đó dán đường dẫn hoặc ID thư mục vào bên dưới.",
      driveSetupStep4: "Bấm Lưu cấu hình Drive, sau đó bấm Kết nối Google Drive và cấp quyền truy cập.",
      driveSavedMsg: "Đã lưu cấu hình Google Drive.",
      driveConnectedMsg: "Đã kết nối và bật Google Drive cá nhân!",
      driveDisconnectedMsg: "Đã ngắt kết nối tài khoản Google Drive.",
      driveTestSuccessMsg: "Kết nối thành công — cả hai thư mục đều sẵn sàng.",
      driveTestPartialMsg: "Đã kết nối Google Drive nhưng một hoặc nhiều thư mục chỉ định chưa truy cập được.",
      driveTestFailed: "Không thể kết nối Google Drive. Vui lòng kiểm tra cấu hình hoặc kết nối lại.",
      driveQuotaLabel: "Dung lượng Drive đã dùng",
      driveVideosFolderStatus: "Thư mục Video",
      driveDocumentsFolderStatus: "Thư mục Tài liệu",
      driveFolderOk: "Ghi được",
      driveSaveCredsFirst: "Vui lòng nhập và lưu OAuth Client ID cùng Client Secret trước.",
      driveDisconnectConfirmTitle: "Ngắt kết nối Google Drive?",
      driveDisconnectConfirmBody: "Các tệp mới vượt quá giới hạn cục bộ sẽ không tải lên được và tệp đang lưu trên Drive sẽ tạm không mở được cho đến khi kết nối lại.",
      bandListeningTitle: "Nghe (Học thuật & Tổng quát)",
      bandAcademicReadingTitle: "Đọc (Học thuật)",
      bandGeneralReadingTitle: "Đọc (Tổng quát)",
      controlsNavGeneral: "Truy cập & Học tập",
      controlsNavGeneralSub: "Đăng ký, công cụ học & mặc định",
      controlsNavStorage: "Lưu trữ & Tải lên",
      controlsNavStorageSub: "Giới hạn tệp & lưu trữ đám mây",
      controlsNavEmail: "Email & Mẫu thư",
      controlsNavEmailSub: "Xác nhận email & nội dung thư",
      controlsNavMaintenance: "Hệ thống & Bảo trì",
      controlsNavMaintenanceSub: "Thông báo bảo trì & đặt lại",
      controlsAccessCardTitle: "Đăng ký & Tham gia lớp học",
      controlsAccessCardSub: "Kiểm soát cách học viên mới đăng ký tài khoản và tham gia lớp học.",
      controlsLearningCardTitle: "Tính năng học tập & Giá trị mặc định",
      controlsLearningCardSub: "Bật hoặc tắt các công cụ học tập và thiết lập giá trị khởi đầu cho học viên.",
      controlsStorageCardTitle: "Giới hạn tải lên máy chủ",
      controlsStorageCardSub: "Thiết lập dung lượng tối đa cho các tệp lưu trực tiếp trên máy chủ.",
      controlsEmailPolicySub: "Chọn chính sách xác nhận email cho học viên mới và kiểm tra gửi thư.",
      controlsMaintenanceCardTitle: "Thông báo bảo trì",
      controlsMaintenanceCardSub: "Hiển thị thông báo tạm thời trên toàn hệ thống cho giáo viên và học viên.",
      controlsDangerZoneTitle: "Đặt lại cài đặt",
      controlsDangerZoneSub: "Khôi phục giao diện, tên mục và cài đặt hệ thống về mặc định ban đầu. Tài khoản, lớp học và dữ liệu học tập sẽ không bị xóa.",
      resetDefaultsConfirmTitle: "Khôi phục toàn bộ cài đặt về mặc định?",
      resetDefaultsConfirmBody: "Thao tác này sẽ đặt lại giao diện, tên mục thanh bên, các tính năng và giá trị mặc định. Tài khoản, lớp học, tài liệu và bài làm của học viên vẫn được giữ nguyên.",
      unsavedChangesBadge: "Chưa lưu",
      saveSectionBtn: "Lưu thay đổi",
      clearNoticeBtn: "Xóa thông báo",
      maintenanceActiveBadge: "Đang hiện",
      maintenanceInactiveBadge: "Đang tắt",
      featuresActiveSummary: "{active}/{total} đang bật",
      localLimitSummary: "Tối đa {mb} MB",
      driveReadySummary: "Đám mây đang bật",
      emailConnectedSummary: "Đã kết nối",
      emailNotSetSummary: "Chưa cấu hình",
      storageOpsTitle: "Bộ nhớ, Bộ đệm & Hàng đợi phiên âm",
      storageOpsSubtitle: "Theo dõi dung lượng ổ đĩa, dọn bộ đệm tạm, chuyển tệp dung lượng lớn lên Google Drive và quản lý tiến trình tạo bản ghi.",
      storageLocalUploads: "Tệp lưu tại máy chủ",
      storageCloudFiles: "Google Drive",
      storageCaches: "Bộ đệm âm thanh & xem trước",
      storageDatabase: "Cơ sở dữ liệu",
      storageFilesUnit: "tệp",
      storageTtsLabel: "Âm thanh",
      storagePreviewLabel: "Xem trước",
      pruneTtsBtn: "Xóa bộ đệm âm thanh",
      prunePreviewBtn: "Xóa bộ đệm xem trước",
      offloadDriveBtn: "Chuyển tệp lớn lên Drive",
      offloadDriveConfirmTitle: "Chuyển tệp lớn sang Google Drive?",
      offloadDriveConfirmBody: "Tối đa 5 video hoặc tài liệu vượt ngưỡng sẽ được tải lên Google Drive và xóa bản cục bộ sau khi xác nhận thành công.",
      pruneCacheConfirmTitle: "Xóa các tệp đệm tạm?",
      pruneCacheConfirmBody: "Các tệp tạm sẽ được xóa để giải phóng dung lượng và tự động tạo lại khi cần.",
      queueTitle: "Hàng đợi tạo bản ghi",
      queueRuntimeActive: "Đang chạy",
      queueRuntimeIdle: "Đang nghỉ",
      queueRuntimeReady: "Sẵn sàng (tối đa {max})",
      queueWorkersActive: "Đang chạy {active}/{max} luồng",
      queueClearFailedBtn: "Xóa mục lỗi",
      queueColFile: "Tệp đa phương tiện",
      queueColStatus: "Trạng thái",
      queueColUpdated: "Cập nhật",
      queueColActions: "Thao tác",
      queueEmpty: "Chưa có tiến trình tạo bản ghi nào.",
      queueRetryBtn: "Thử lại",
      queueCancelBtn: "Hủy",
      queueStatusQueued: "Đang chờ",
      queueStatusProcessing: "Đang xử lý",
      queueStatusReady: "Hoàn tất",
      queueStatusFailed: "Lỗi",
      storageRefreshAria: "Làm mới thống kê bộ nhớ",
      storageActionSuccess: "Đã thực hiện thao tác bộ nhớ.",
      storageLoadError: "Không thể tải thông tin bộ nhớ và hàng đợi.",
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
      rubricBreakdown: "Phân tích thang điểm bài viết",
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
      submittedAttachmentLabel: "Tệp đã nộp",
      adjustedTag: "đã điều chỉnh",
      teacherNotePrefix: "Ghi chú giáo viên",
      bandPrefix: "Điểm",
      noSkillDataYet: "Chưa có dữ liệu điểm kỹ năng.",
      averageBandLabel: "Điểm trung bình",
      bandTrajectoryEmpty: "Hoàn thành một đề thi thử IELTS để xem biểu đồ tiến bộ.",
      trajectorySinglePointHint: "Hoàn thành thêm một bài thi thử được chấm điểm để nối đường xu hướng.",
      overallLabel: "Tổng điểm",
      writingT1Short: "Viết T1",
      writingT2Short: "Viết T2",
      waveformScrubberLabel: "Thanh tiến độ bài nói",
      jumpToNoteAt: "Nhảy tới ghi chú tại {time}: {label}",
      criterionTaTrFc: "TA/TR/FC",
      criterionCc: "Mạch lạc",
      criterionLexical: "Từ vựng",
      criterionGrammar: "Ngữ pháp",
      criterionPronunciation: "Phát âm",
      retryMissedBtn: "Làm lại câu sai",
      retryMissedTitle: "Luyện lại các câu làm sai",
      retryMissedSubtitle: "Chỉ luyện lại những câu bạn đã làm sai. Điểm bài đã chấm sẽ không thay đổi.",
      retryCheckBtn: "Kiểm tra",
      retryResetBtn: "Làm lại từ đầu",
      retryFixedProgress: "đã sửa đúng",
      retryAllFixedTitle: "Đã sửa đúng toàn bộ câu sai!",
      retryPrevWrongPrefix: "Câu trả lời trước",
      retryShowAnswer: "Hiện đáp án",
      listeningAudioReview: "Âm thanh & Bản ghi bài nghe",
    },
    schedule: {
      eyebrow: "Lịch dạy & Phòng học",
      title: "Lịch học của tôi",
      subtitleTeacher: "Quản lý các buổi học lớp, lịch kèm 1-1 và điểm danh học viên.",
      subtitleStudent: "Xem lịch lớp, buổi học 1-1 sắp tới và vào phòng học trực tuyến.",
      newSessionBtn: "Lên lịch buổi học",
      modalSub: "Tạo buổi học 1-1 hoặc buổi học cho cả lớp.",
      typeOneOnOne: "Học viên 1-1",
      filterClasses: "Lớp học",
      oneOnOneDefaultTitle: "Buổi học 1-1",
      studentSessionsTitle: "Lịch học & Điểm danh",
      scheduleOneOnOne: "Đặt lịch 1-1",
      openFullSchedule: "Xem toàn bộ lịch",
      noSessionsForStudent: "Chưa có buổi học nào được lên lịch cho học viên này.",
      emptyTitle: "Chưa có buổi học nào",
      emptyDescTeacher: "Hãy lên lịch buổi học lớp hoặc buổi kèm 1-1 để bắt đầu.",
      emptyDescStudent: "Các buổi học lớp và buổi kèm 1-1 sắp tới sẽ hiện ở đây.",
      lessonSummaryLabel: "Tóm tắt buổi học (tùy chọn)",
      lessonSummaryPh: "Nội dung chính, điểm ngữ pháp hoặc dặn dò bài tập sau buổi học...",
      lessonBundleTitle: "Bộ tài nguyên buổi học",
      attachResourcesLabel: "Đính kèm tài liệu, bộ từ vựng hoặc bài tập",
      addResourceBtn: "Đính kèm",
      resourceTypeMaterial: "Tài liệu",
      resourceTypeVocab: "Bộ từ vựng",
      resourceTypeExercise: "Bài tập",
      resourceTypeIelts: "Đề IELTS",
      selectResourcePlaceholder: "Chọn mục để đính kèm...",
      noResourcesAttached: "Chưa đính kèm tài nguyên nào.",
      removeResource: "Gỡ tài nguyên đính kèm",
    },
    attendance: {
      modalTitle: "Điểm danh buổi học",
      markBtn: "Điểm danh",
      saveBtn: "Lưu điểm danh",
      markAllPresent: "Đánh dấu tất cả có mặt",
      defaultDurationLabel: "Thời lượng buổi học",
      durationOverride: "Số phút học thực tế",
      notePlaceholder: "Ghi chú thêm (vd: vào muộn, học bù)...",
      noStudents: "Chưa có học viên nào cho buổi học này.",
      loadError: "Không thể tải danh sách điểm danh.",
      saveError: "Không thể lưu điểm danh. Vui lòng thử lại.",
      markedCount: "Đã điểm danh {n}",
      statusPresent: "Có mặt",
      statusLate: "Đi muộn",
      statusAbsent: "Vắng mặt",
      statusExcused: "Có phép",
      statusMakeup: "Học bù",
    },
    audience: {
      label: "Đối tượng áp dụng",
      allStudents: "Tất cả học viên",
      specificClassroom: "Lớp học cụ thể",
      ieltsStudents: "Học viên IELTS",
      communicationStudents: "Học viên Giao tiếp",
      specificStudent: "Một học viên cụ thể",
      privateOnly: "Chỉ mình tôi (Riêng tư)",
      classroomLabel: "Lớp học",
      studentLabel: "Học viên",
      noClassroomsOption: "Chưa có lớp học nào",
      noStudentsOption: "Chưa có học viên nào",
      selectClassroomError: "Vui lòng chọn một lớp học.",
      selectStudentError: "Vui lòng chọn một học viên.",
    },
    transcript: {
      panelTitle: "Bản ghi lời thoại",
      loading: "Đang tải bản ghi...",
      loadError: "Không thể tải bản ghi lời thoại.",
      generateBtn: "Tạo bản ghi",
      generatingBtn: "Đang tạo...",
      regenerateBtn: "Tạo lại",
      retryBtn: "Thử lại",
      generateError: "Không thể bắt đầu tạo bản ghi. Vui lòng thử lại.",
      saveError: "Không thể lưu chỉnh sửa bản ghi.",
      emptyEditError: "Bản ghi không được để trống.",
      statusReady: "Sẵn sàng",
      statusQueued: "Đang chờ",
      statusProcessing: "Đang xử lý",
      editedBadge: "Đã chỉnh sửa",
      processingNotice: "Đang tạo bản ghi ở chế độ nền. Bạn có thể tiếp tục làm việc và quay lại sau ít phút.",
      generatingPart: "Đang tạo bản ghi phần",
      ieltsGeneratedSuccess: "Đã tạo xong bản ghi. Hãy rà soát và lưu thay đổi bài thi.",
      failedFallback: "Không thể hoàn tất tạo bản ghi. Vui lòng thử lại.",
      emptyHint: "Tạo bản ghi có mốc thời gian hoặc tải phụ đề để bật phụ đề video và luyện nghe chép từng câu.",
      uploadOnlyHint: "Tải tệp phụ đề để bật phụ đề video và chế độ luyện nghe chép từng câu.",
      uploadSubtitlesBtn: "Tải phụ đề",
      subtitlesUploaded: "Đã tải và đồng bộ phụ đề.",
      invalidSubtitleFile: "Không đọc được nội dung phụ đề từ tệp này. Vui lòng chọn tệp phụ đề VTT hoặc SRT hợp lệ.",
      clickLineHint: "Nhấn vào bất kỳ mốc thời gian hoặc dòng nào để phát từ đúng đoạn đó.",
      clickLineAndWordHint: "Nhấn vào dòng để phát từ đoạn đó, hoặc nhấp đúp vào bất kỳ từ nào để lưu vào Từ vựng.",
      searchPlaceholder: "Tìm trong bản ghi...",
      noMatchingLines: "Không tìm thấy dòng nào phù hợp.",
      jumpToTimestamp: "Chuyển tới mốc thời gian này",
      doubleClickSaveWord: "Nhấp đúp để lưu vào Từ vựng",
      saveSelectionTooltip: "Lưu cụm từ đang bôi đen vào Từ vựng",
      wordSaved: "Đã lưu \"{word}\" vào Từ vựng.",
      wordAlreadySaved: "\"{word}\" đã có trong bộ Từ vựng của bạn.",
      saveWordError: "Không thể lưu từ vào Kho từ vựng.",
      captionsTrackLabel: "Tiếng Anh",
      loopSentenceBtn: "Lặp lại câu này",
      stopLoopBtn: "Dừng lặp",
      loopingBanner: "Đang lặp",
      loopRecordBtn: "Ghi âm nhại lại",
      loopStopRecordBtn: "Dừng",
      loopPlayVoiceBtn: "Nghe giọng tôi",
    },
    dictation: {
      eyebrow: "LUYỆN NGHE CHÉP CHÍNH TẢ",
      subtitle: "Nghe từng câu và gõ lại những gì bạn nghe được.",
      ieltsSubtitle: "Luyện nghe IELTS từng câu một với phản hồi chấm từng từ tức thì.",
      practiceBtn: "Luyện nghe chép",
      shortBtn: "Nghe chép",
      backToMaterials: "Quay lại Tài liệu",
      backToTest: "Quay lại phòng chờ thi",
      notReadyTitle: "Chưa sẵn sàng luyện nghe chép",
      notReadyTeacherHint: "Hãy tạo bản ghi bên dưới để mở khóa chế độ luyện nghe chép từng câu cho tệp này.",
      notReadyStudentDesc: "Tệp ghi âm này chưa có bản ghi lời thoại.",
      ieltsNotReadyTeacherDesc: "Mở trình chỉnh sửa bài thi và nhấn Tạo bản ghi ở phần âm thanh Nghe để bật luyện nghe chép.",
      ieltsUnavailableTitle: "Chế độ nghe chép hiện chưa khả dụng",
      ieltsUnavailableDesc: "Luyện nghe chép chỉ khả dụng ở Chế độ Luyện tập và ngoài phiên Thi thật đang diễn ra.",
      sentenceCounter: "Câu {current} / {total}",
      completedLabel: "Đã chấm",
      avgAccuracyLabel: "Độ chính xác",
      playSentenceBtn: "Phát",
      pauseBtn: "Tạm dừng",
      replayBtn: "Nghe lại",
      loopLabel: "Lặp lại",
      shortcutHint: "Phím tắt: Alt + R phát lại · Ctrl + Space phát/tạm dừng · Enter kiểm tra / câu tiếp · Ctrl + ←/→ chuyển câu",
      typeWhatYouHear: "Gõ lại câu bạn nghe được",
      inputPlaceholder: "Nghe kỹ và nhập câu trả lời tại đây...",
      checkBtn: "Kiểm tra",
      hintBtn: "Gợi ý",
      showAnswerBtn: "Xem đáp án",
      hideAnswerBtn: "Ẩn đáp án",
      prevBtn: "Câu trước",
      nextBtn: "Câu tiếp",
      finishBtn: "Hoàn thành",
      perfectMatch: "Chính xác tuyệt đối!",
      matchedSummary: "Đúng {matched} / {total} từ",
      clickWordToSave: "Nhấn vào bất kỳ từ nào để lưu vào Từ vựng",
      referenceSentence: "Câu mẫu",
      jumpToSentence: "Chuyển nhanh tới câu",
      summaryTitle: "Hoàn thành phiên luyện nghe chép",
      summarySubtitle: "Làm tốt lắm! Bạn có thể xem lại các câu khó hoặc luyện lại bài nghe.",
      reviewSentences: "Xem lại các câu",
      practiceAgain: "Luyện lại",
      bestScoreBadge: "Cao nhất",
    },
    analytics: {
      questionTypesTitle: "Độ chính xác theo dạng câu hỏi",
      questionTypesSub: "Các dạng câu hỏi yếu nhất xếp trước để ưu tiên ôn tập.",
      questionTypesEmpty: "Hoàn thành các bài luyện tập trắc nghiệm/điền từ để xem phân tích theo dạng câu hỏi.",
      dictationHistoryTitle: "Tiến độ luyện nghe chép chính tả",
      dictationHistorySub: "Các bài nghe chép chính tả đã lưu và độ chính xác cao nhất.",
      dictationAttemptsUnit: "lượt",
      dictationCompletedTag: "Hoàn thành",
      dictationInProgressTag: "Đang luyện",
      dictationTracksPracticed: "Bài nghe đã luyện",
      dictationAvgBest: "Độ chính xác TB",
      dictationActiveStudents: "Học viên đã luyện",
    },
    notFound: {
      eyebrow: "Lỗi 404",
      title: "Không tìm thấy trang",
      desc: "Trang bạn đang tìm không tồn tại hoặc đã được di chuyển.",
      goHome: "Về trang giới thiệu",
    },
  },
};

export const DEFAULT_ENGLISH_NAV_LABELS: Record<string, keyof Messages["nav"]> = {
  Dashboard: "dashboard",
  Schedule: "schedule",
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

/**
 * Resolves compact labels for narrow mobile bottom navigation tabs when the
 * admin has not customized the default label.
 */
export function resolveMobileNavLabel(
  configuredLabel: string,
  fallbackKey: keyof Messages["nav"],
  shortKey: keyof Messages["nav"],
  locale: Locale,
): string {
  const isDefault =
    !configuredLabel.trim() || DEFAULT_ENGLISH_NAV_LABELS[configuredLabel] === fallbackKey;
  if (isDefault) {
    return MESSAGES[locale].nav[shortKey];
  }
  return resolveNavLabel(configuredLabel, fallbackKey, locale);
}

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
    demoAccounts: string;
    fillDemo: string;
    registerTitle: string;
    registerSubtitle: string;
    fullName: string;
    passwordRule: string;
    createPasswordPlaceholder: string;
    creatingAccount: string;
    alreadyHaveAccount: string;
    registrationDisabled: string;
    backToSignIn: string;
  };
  landing: {
    pill: string;
    heroStart: string;
    heroHighlight: string;
    heroEnd: string;
    heroDesc: string;
    openDemo: string;
    createStudent: string;
    listeningTitle: string;
    listeningDesc: string;
    readingTitle: string;
    readingDesc: string;
    writingTitle: string;
    writingDesc: string;
    speakingTitle: string;
    speakingDesc: string;
    feedbackEyebrow: string;
    feedbackTitle: string;
    sampleReport: string;
    overall: string;
    localFirstNote: string;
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
      demoAccounts: "Seeded Demo Accounts",
      fillDemo: "Fill",
      registerTitle: "Create student account",
      registerSubtitle: "Join your teacher's classroom with a code and track your IELTS progress.",
      fullName: "Full name",
      passwordRule: "At least 8 characters",
      createPasswordPlaceholder: "Create a strong password",
      creatingAccount: "Creating account...",
      alreadyHaveAccount: "Already have an account?",
      registrationDisabled:
        "Public student self-registration is currently disabled. Please ask your teacher or administrator to create your account.",
      backToSignIn: "← Back to sign in",
    },
    landing: {
      pill: "English Classrooms · Inline Grading · 4-Skill IELTS Practice",
      heroStart: "Teach English and run authentic",
      heroHighlight: "IELTS mock exams",
      heroEnd: "in one calm workspace.",
      heroDesc:
        "Build classrooms with instant join codes, bulk-import exercises or PDF worksheets, grade essays with sentence-level annotations and official 4-criterion rubrics, and deliver computer-based Listening, Reading, Writing, and Speaking practice.",
      openDemo: "Open Demo Workspace",
      createStudent: "Create Student Account",
      listeningTitle: "Listening Lab",
      listeningDesc:
        "Smooth audio playback, quick speaker check, and authentic timed exam mode with 40 questions.",
      readingTitle: "Split-Pane Reading",
      readingDesc:
        "Comfortable reading typography with saved highlights, notes, T/F/NG, and matching headings.",
      writingTitle: "Timed Writing Studio",
      writingDesc:
        "Task 1 charts and Task 2 essays with live word counts, optional spellcheck, and automatic saving.",
      speakingTitle: "Speaking Recorder",
      speakingDesc:
        "Guided Part 1–3 cue cards with prep and speaking timers, in-browser recording, and audio file upload.",
      feedbackEyebrow: "Built for Detailed Teacher Feedback",
      feedbackTitle: "Stop emailing marked-up Word docs back and forth.",
      sampleReport: "Sample IELTS Band Report",
      overall: "Overall",
      localFirstNote: "Private, self-hosted classroom data and recordings — fast, secure, and under your control.",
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
      modeLearnDesc: "Multiple choice and typing practice to lock in recall.",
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
      demoAccounts: "Tài khoản mẫu (Demo)",
      fillDemo: "Điền",
      registerTitle: "Tạo tài khoản học viên",
      registerSubtitle: "Tham gia lớp học bằng mã mời và theo dõi tiến độ band IELTS của bạn.",
      fullName: "Họ và tên",
      passwordRule: "Tối thiểu 8 ký tự",
      createPasswordPlaceholder: "Tạo mật khẩu mạnh",
      creatingAccount: "Đang tạo tài khoản...",
      alreadyHaveAccount: "Đã có tài khoản?",
      registrationDisabled:
        "Đăng ký tự do hiện đã được quản trị viên tạm tắt. Vui lòng liên hệ giáo viên hoặc quản trị viên để được cấp tài khoản.",
      backToSignIn: "← Quay lại đăng nhập",
    },
    landing: {
      pill: "Lớp học tiếng Anh · Chấm bài chi tiết · Luyện thi IELTS 4 kỹ năng",
      heroStart: "Dạy tiếng Anh và tổ chức",
      heroHighlight: "thi thử IELTS",
      heroEnd: "trong một không gian tập trung.",
      heroDesc:
        "Tạo lớp học với mã mời & QR, nhập bài tập hàng loạt hoặc phiếu PDF, chấm bài viết trực tiếp trên từng câu theo 4 tiêu chí IELTS chuẩn, và luyện đủ 4 kỹ năng Nghe, Đọc, Viết, Nói trên máy tính.",
      openDemo: "Mở không gian Demo",
      createStudent: "Tạo tài khoản Học viên",
      listeningTitle: "Phòng luyện Nghe",
      listeningDesc:
        "Âm thanh mượt mà, kiểm tra loa nhanh và chế độ Thi bấm giờ với 40 câu hỏi như thi thật.",
      readingTitle: "Phòng Đọc chia đôi",
      readingDesc:
        "Phông chữ dễ đọc, tô màu & ghi chú tự động lưu, hỗ trợ T/F/NG và nối tiêu đề.",
      writingTitle: "Phòng Viết bấm giờ",
      writingDesc:
        "Đề Task 1 kèm biểu đồ & Task 2 với đếm từ trực tiếp, tùy chọn kiểm tra chính tả và tự động lưu.",
      speakingTitle: "Ghi âm Speaking",
      speakingDesc:
        "Thẻ gợi ý Part 1–3 có hẹn giờ chuẩn bị & nói, ghi âm trực tiếp hoặc tải tệp âm thanh.",
      feedbackEyebrow: "Thiết kế cho giáo viên chấm bài chi tiết",
      feedbackTitle: "Không còn phải gửi qua lại hàng tá file Word sửa tay.",
      sampleReport: "Báo cáo điểm IELTS mẫu",
      overall: "Tổng điểm",
      localFirstNote: "Dữ liệu lớp học và bản ghi âm được lưu trữ riêng tư, nhanh và an toàn.",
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
      modeLearnDesc: "Trắc nghiệm và gõ lại giúp ghi nhớ sâu hơn.",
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

// ─── Internationalization (i18n) ──────────────────────────────────────────────

export type AppLocale = 'en' | 'az';

export interface TranslationDictionary {
  common: {
    appName: string;
    studio: string;
    viewer: string;
    tagline: string;
    save: string;
    saving: string;
    saved: string;
    cancel: string;
    delete: string;
    duplicate: string;
    edit: string;
    export: string;
    import: string;
    preview: string;
    close: string;
    confirm: string;
    search: string;
    loading: string;
    back: string;
    next: string;
    previous: string;
    finish: string;
    settings: string;
    help: string;
    about: string;
    yes: string;
    no: string;
  };
  nav: {
    dashboard: string;
    myQuizzes: string;
    questionLibrary: string;
    mediaLibrary: string;
    settings: string;
    newQuiz: string;
  };
  dashboard: {
    title: string;
    welcome: string;
    totalQuizzes: string;
    drafts: string;
    readyToExport: string;
    quickActions: string;
    createQuiz: string;
    createQuizDesc: string;
    importQuiz: string;
    importQuizDesc: string;
    recentQuizzes: string;
    viewAll: string;
    noQuizzesTitle: string;
    noQuizzesDesc: string;
    createFirstQuiz: string;
  };
  editor: {
    questions: string;
    addQuestion: string;
    quizSettings: string;
    questionSettings: string;
    quizTitlePlaceholder: string;
    questionText: string;
    questionTextPlaceholder: string;
    explanation: string;
    explanationPlaceholder: string;
    timerSeconds: string;
    points: string;
    partialCredit: string;
    caseSensitive: string;
    noQuestionSelected: string;
    noQuestionHint: string;
    undo: string;
    redo: string;
    previewMode: string;
    exitPreview: string;
    exportQuizx: string;
    attachMedia: string;
    removeMedia: string;
    replaceMedia: string;
  };
  questionTypes: {
    multiple_choice: string;
    true_false: string;
    multiple_select: string;
    image_question: string;
    fill_in_the_blank: string;
    matching_pairs: string;
  };
  viewer: {
    openQuiz: string;
    dropHint: string;
    recentQuizzes: string;
    noRecentTitle: string;
    noRecentDesc: string;
    startQuiz: string;
    selectMode: string;
    individualMode: string;
    individualDesc: string;
    teamMode: string;
    teamDesc: string;
    selfPacedMode: string;
    selfPacedDesc: string;
    playerName: string;
    addPlayer: string;
    addTeam: string;
    teamName: string;
    submitAnswer: string;
    nextQuestion: string;
    showLeaderboard: string;
    showResults: string;
    correct: string;
    incorrect: string;
    timeUp: string;
    leaderboard: string;
    finalResults: string;
    exportCsv: string;
    playAgain: string;
    fullscreen: string;
    pause: string;
    resume: string;
    sessionHistory: string;
  };
  settings: {
    language: string;
    localProfile: string;
    displayName: string;
    storageNotice: string;
  };
}

export const TRANSLATIONS: Record<AppLocale, TranslationDictionary> = {
  en: {
    common: {
      appName: 'Quizora',
      studio: 'Studio',
      viewer: 'Viewer',
      tagline: 'Create. Export. Play.',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved',
      cancel: 'Cancel',
      delete: 'Delete',
      duplicate: 'Duplicate',
      edit: 'Edit',
      export: 'Export',
      import: 'Import',
      preview: 'Preview',
      close: 'Close',
      confirm: 'Confirm',
      search: 'Search…',
      loading: 'Loading…',
      back: 'Back',
      next: 'Next',
      previous: 'Previous',
      finish: 'Finish',
      settings: 'Settings',
      help: 'Help',
      about: 'About Quizora',
      yes: 'Yes',
      no: 'No',
    },
    nav: {
      dashboard: 'Dashboard',
      myQuizzes: 'My Quizzes',
      questionLibrary: 'Question Library',
      mediaLibrary: 'Media Library',
      settings: 'Settings',
      newQuiz: 'New Quiz',
    },
    dashboard: {
      title: 'Dashboard',
      welcome: 'Welcome to Quizora Studio. Create. Export. Play.',
      totalQuizzes: 'Total Quizzes',
      drafts: 'Drafts',
      readyToExport: 'Ready to Export',
      quickActions: 'Quick actions',
      createQuiz: 'Create Quiz',
      createQuizDesc: 'Start from scratch',
      importQuiz: 'Import .quizx',
      importQuizDesc: 'Open an existing package',
      recentQuizzes: 'Recent quizzes',
      viewAll: 'View all →',
      noQuizzesTitle: 'No quizzes yet',
      noQuizzesDesc: 'Create your first quiz and export it as a .quizx file for offline play.',
      createFirstQuiz: 'Create your first quiz',
    },
    editor: {
      questions: 'Questions',
      addQuestion: 'Add',
      quizSettings: 'Quiz Settings',
      questionSettings: 'Question Settings',
      quizTitlePlaceholder: 'Quiz title…',
      questionText: 'Question text',
      questionTextPlaceholder: 'Type your question here…',
      explanation: 'Explanation (shown after answer)',
      explanationPlaceholder: 'Optional: explain the correct answer…',
      timerSeconds: 'Timer (seconds)',
      points: 'Points',
      partialCredit: 'Partial credit',
      caseSensitive: 'Case sensitive',
      noQuestionSelected: 'No question selected',
      noQuestionHint: 'Add a question from the left panel to get started.',
      undo: 'Undo',
      redo: 'Redo',
      previewMode: 'Preview Mode',
      exitPreview: 'Exit Preview',
      exportQuizx: 'Export .quizx',
      attachMedia: 'Attach media',
      removeMedia: 'Remove media',
      replaceMedia: 'Replace media',
    },
    questionTypes: {
      multiple_choice: 'Multiple Choice',
      true_false: 'True / False',
      multiple_select: 'Multiple Select',
      image_question: 'Image Question',
      fill_in_the_blank: 'Fill in the Blank',
      matching_pairs: 'Matching Pairs',
    },
    viewer: {
      openQuiz: 'Open Quiz (.quizx)',
      dropHint: 'Drag and drop a .quizx package anywhere on this window',
      recentQuizzes: 'Recent Quizzes',
      noRecentTitle: 'No recent quizzes',
      noRecentDesc: 'Open a .quizx package created in Quizora Studio to play offline.',
      startQuiz: 'Start Quiz',
      selectMode: 'Select Game Mode',
      individualMode: 'Individual Mode',
      individualDesc: 'Players take turns on one shared computer',
      teamMode: 'Team Mode',
      teamDesc: 'Compete in teams with color badges and live standings',
      selfPacedMode: 'Self-paced Mode',
      selfPacedDesc: 'Navigate freely with immediate answer feedback',
      playerName: 'Player name',
      addPlayer: 'Add Player',
      addTeam: 'Add Team',
      teamName: 'Team name',
      submitAnswer: 'Submit Answer',
      nextQuestion: 'Next Question',
      showLeaderboard: 'Leaderboard',
      showResults: 'Final Results',
      correct: 'Correct!',
      incorrect: 'Incorrect',
      timeUp: "Time's up!",
      leaderboard: 'Leaderboard',
      finalResults: 'Final Results',
      exportCsv: 'Export CSV',
      playAgain: 'Play Again',
      fullscreen: 'Presentation Mode',
      pause: 'Pause',
      resume: 'Resume',
      sessionHistory: 'Session History',
    },
    settings: {
      language: 'Interface Language',
      localProfile: 'Local Profile',
      displayName: 'Display Name',
      storageNotice:
        'Browser data is stored locally in IndexedDB and may be lost if browser storage is cleared. Export quizzes as .quizx files for backup.',
    },
  },
  az: {
    common: {
      appName: 'Quizora',
      studio: 'Studiya',
      viewer: 'Oynadıcı',
      tagline: 'Yarat. İxrac et. Oyna.',
      save: 'Yadda saxla',
      saving: 'Saxlanılır…',
      saved: 'Saxlanıldı',
      cancel: 'Ləğv et',
      delete: 'Sil',
      duplicate: 'Kopyala',
      edit: 'Redaktə et',
      export: 'İxrac et',
      import: 'İdxal et',
      preview: 'Önizləmə',
      close: 'Bağla',
      confirm: 'Təsdiqlə',
      search: 'Axtar…',
      loading: 'Yüklənir…',
      back: 'Geri',
      next: 'Növbəti',
      previous: 'Əvvəlki',
      finish: 'Bitir',
      settings: 'Ayarlar',
      help: 'Kömək',
      about: 'Quizora haqqında',
      yes: 'Bəli',
      no: 'Xeyr',
    },
    nav: {
      dashboard: 'İdarə Paneli',
      myQuizzes: 'Viktorinalarım',
      questionLibrary: 'Sual Kitabxanası',
      mediaLibrary: 'Media Kitabxanası',
      settings: 'Ayarlar',
      newQuiz: 'Yeni Viktorina',
    },
    dashboard: {
      title: 'İdarə Paneli',
      welcome: 'Quizora Studiyaya xoş gəlmisiniz. Yarat. İxrac et. Oyna.',
      totalQuizzes: 'Ümumi Viktorina',
      drafts: 'Qaralamalar',
      readyToExport: 'İxraca Hazır',
      quickActions: 'Sürətli əməliyyatlar',
      createQuiz: 'Viktorina Yarat',
      createQuizDesc: 'Sıfırdan başla',
      importQuiz: '.quizx İdxal Et',
      importQuizDesc: 'Mövcud paketi aç',
      recentQuizzes: 'Son viktorinalar',
      viewAll: 'Hamısına bax →',
      noQuizzesTitle: 'Hələ viktorina yoxdur',
      noQuizzesDesc:
        'İlk viktorinanızı yaradın və oflayn oynamaq üçün .quizx faylı kimi ixrac edin.',
      createFirstQuiz: 'İlk viktorinanı yarat',
    },
    editor: {
      questions: 'Suallar',
      addQuestion: 'Əlavə et',
      quizSettings: 'Viktorina Ayarları',
      questionSettings: 'Sual Ayarları',
      quizTitlePlaceholder: 'Viktorina başlığı…',
      questionText: 'Sual mətni',
      questionTextPlaceholder: 'Sualınızı buraya yazın…',
      explanation: 'İzah (cavabdan sonra göstərilir)',
      explanationPlaceholder: 'İstəyə bağlı: düzgün cavabı izah edin…',
      timerSeconds: 'Taymer (saniyə)',
      points: 'Xal',
      partialCredit: 'Qismən xal',
      caseSensitive: 'Böyük/kiçik hərf həssaslığı',
      noQuestionSelected: 'Sual seçilməyib',
      noQuestionHint: 'Başlamaq üçün sol paneldən sual əlavə edin.',
      undo: 'Geri al',
      redo: 'İrəli al',
      previewMode: 'Önizləmə Rejimi',
      exitPreview: 'Önizləmədən çıx',
      exportQuizx: '.quizx İxrac Et',
      attachMedia: 'Media əlavə et',
      removeMedia: 'Medianı sil',
      replaceMedia: 'Medianı dəyiş',
    },
    questionTypes: {
      multiple_choice: 'Çoxseçimli',
      true_false: 'Doğru / Yanlış',
      multiple_select: 'Çoxlu Seçim',
      image_question: 'Şəkilli Sual',
      fill_in_the_blank: 'Boşluğu Doldur',
      matching_pairs: 'Uyğunlaşdırma',
    },
    viewer: {
      openQuiz: 'Viktorina Aç (.quizx)',
      dropHint: '.quizx paketini bu pəncərənin üzərinə sürükləyib buraxın',
      recentQuizzes: 'Son Viktorinalar',
      noRecentTitle: 'Son viktorina yoxdur',
      noRecentDesc: 'Oflayn oynamaq üçün Quizora Studiyada yaradılmış .quizx paketini açın.',
      startQuiz: 'Viktorinanı Başlat',
      selectMode: 'Oyun Rejimini Seçin',
      individualMode: 'Fərdi Rejim',
      individualDesc: 'Oyunçular bir paylaşılan kompüterdə növbə ilə oynayır',
      teamMode: 'Komanda Rejimi',
      teamDesc: 'Rəng nişanları və canlı cədvəllə komandalarda yarışın',
      selfPacedMode: 'Sərbəst Rejim',
      selfPacedDesc: 'Dərhal cavab rəyi ilə sərbəst naviqasiya',
      playerName: 'Oyunçu adı',
      addPlayer: 'Oyunçu Əlavə Et',
      addTeam: 'Komanda Əlavə Et',
      teamName: 'Komanda adı',
      submitAnswer: 'Cavabı Təsdiqlə',
      nextQuestion: 'Növbəti Sual',
      showLeaderboard: 'Liderlər Cədvəli',
      showResults: 'Yekun Nəticələr',
      correct: 'Düzgün!',
      incorrect: 'Yanlış',
      timeUp: 'Vaxt bitdi!',
      leaderboard: 'Liderlər Cədvəli',
      finalResults: 'Yekun Nəticələr',
      exportCsv: 'CSV İxrac Et',
      playAgain: 'Yenidən Oyna',
      fullscreen: 'Təqdimat Rejimi',
      pause: 'Fasilə',
      resume: 'Davam et',
      sessionHistory: 'Sessiya Tarixçəsi',
    },
    settings: {
      language: 'İnterfeys Dili',
      localProfile: 'Yerli Profil',
      displayName: 'Görünən Ad',
      storageNotice:
        'Brauzer məlumatları yerli olaraq IndexedDB-də saxlanılır və brauzer yaddaşı təmizləndikdə silinə bilər. Ehtiyat nüsxə üçün viktorinaları .quizx kimi ixrac edin.',
    },
  },
};

export function getTranslations(locale: AppLocale = 'en'): TranslationDictionary {
  return TRANSLATIONS[locale] ?? TRANSLATIONS.en;
}

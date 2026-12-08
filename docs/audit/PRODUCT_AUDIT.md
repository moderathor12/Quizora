# Quizora — Product Strategy & Product Management Audit

**Audit Agent:** Agent 01 — Product Strategy & Product Management  
**Scope:** `docs/PRD.md`, `docs/ROADMAP.md`, `README.md`, `apps/studio`, `apps/viewer`, `packages/*`, `tests/e2e`  
**Core Product Thesis:** _"Create. Export. Play."_ — Local-first, zero-account, offline-capable teacher-to-classroom interactive quiz workflow.

---

## 1. Executive Summary

Quizora has a strong architectural foundation for its local-first _"Create. Export. Play."_ mission: a browser-based authoring studio (`apps/studio`) backed by IndexedDB, a portable ZIP-based `.quizx` package format (`packages/quizx-core`), shared Zod schemas and deterministic scoring (`packages/quiz-schema`, `packages/game-core`), and a Windows Tauri 2 desktop player (`apps/viewer`) backed by SQLite.

However, **code inspection reveals a material gap between what is documented in `docs/PRD.md` / `docs/ROADMAP.md` and what is actually wired end-to-end in the UI**:

- **Fullscreen Presentation Mode** is explicitly promised in `docs/PRD.md` and `docs/ROADMAP.md`, yet has **zero implementation** in `apps/viewer`.
- **5 Data-Driven Themes** (`classic_blue`, `midnight`, `minimal_light`, `neon`, `classroom`) work in Studio's `QuizPreviewModal` but are **completely ignored in `apps/viewer`**.
- **Author-configured Gameplay Settings** (`shuffleAnswers`, `showCorrectAnswer`, `showExplanation`, `soundEnabled`) are configurable in Studio (`QuizSettingsPanel.tsx`) and saved into `.quizx`, but **ignored by `apps/viewer` during gameplay**.
- **Bilingual Localization (`en` / `az`)** has a complete translation dictionary in `packages/shared-types/src/i18n.ts` and a language toggle in `apps/viewer`, yet **Viewer never reads `TRANSLATIONS`**, and **Studio's Dashboard and Editor are largely hardcoded English**.
- **Draft vs. Ready Lifecycle** is broken in Studio: `useEditorStore.saveNow()` always saves with `isDraft = true`, leaving the Dashboard's "Ready to Export" counter at `0` for all authored quizzes.
- **Self-Paced Mode** in Viewer exposes `jumpToQuestionSelfPaced` in the store, but **provides no UI** for students to navigate or review questions at their own pace.

None of these gaps require abandoning the local-first architecture. Fixing the Studio-to-Viewer contract wiring and hardening teacher/classroom ergonomics should be the immediate **v1.0.1 / v1.1 stabilization priority** before pursuing LAN multiplayer or optional cloud sync.

---

## 2. Feature Classification Matrix

Every documented or expected product feature is classified using the required taxonomy:

- **Implemented and verified**: Code exists, is wired end-to-end, and is covered by automated unit/E2E tests.
- **Implemented but insufficiently tested**: Code exists and is wired, but lacks E2E, desktop runtime, or edge-case test coverage.
- **Partially implemented**: Core logic or one side (Studio or Viewer) exists, but key UI wiring, settings enforcement, or cross-app behavior is missing.
- **Documented but not implemented**: Explicitly claimed in `docs/PRD.md` or `docs/ROADMAP.md`, but absent from the codebase.
- **Missing**: Expected for the target classroom workflow, not implemented, and not yet specified in `docs/PRD.md`.
- **Unknown**: Cannot be verified from static inspection alone without live Windows/Tauri runtime execution.

| Feature / Capability                                                                                             | Classification                            | Evidence (Files / Symbols)                                                                                                                               | Notes                                                                                                                                                                                                  |
| :--------------------------------------------------------------------------------------------------------------- | :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Studio: Zero-account local authoring**                                                                         | Implemented and verified                  | `apps/studio/src/services/database.ts`, `quiz-repository.ts`, `studio.test.tsx`, `tests/e2e/studio-to-viewer.spec.ts`                                    | Works in browser via Dexie/IndexedDB; no login gate.                                                                                                                                                   |
| **Studio: 6 Question Types** (MC, T/F, MS, Image, FIB, Matching)                                                 | Implemented but insufficiently tested     | `apps/studio/src/components/editor/EditorLayout.tsx` (`QUESTION_TYPES`), `QuestionEditor.tsx`, `apps/viewer/src/viewer.test.tsx`                         | All 6 types exist in Editor and Viewer unit tests (`viewer.test.tsx`), but `studio-to-viewer.spec.ts` E2E only tests Multiple Choice + Image.                                                          |
| **Studio: Question reorder, duplicate, undo/redo, autosave**                                                     | Implemented and verified                  | `apps/studio/src/app/editor-store.ts` (`moveQuestion`, `duplicateQuestion`, `undo`, `redo`, `AUTOSAVE_DELAY_MS`), `studio.test.tsx`                      | Verified in `studio.test.tsx`; Ctrl+S / Ctrl+Z / Ctrl+Y wired in `EditorLayout.tsx`.                                                                                                                   |
| **Studio: Media Assets (Image, Audio, Video)**                                                                   | Partially implemented                     | `apps/studio/src/components/editor/MediaUploader.tsx`, `pages/MediaLibraryPage.tsx`, `apps/viewer/src/screens/GameplayScreen.tsx`                        | Image upload & playback verified in E2E; Audio & Video are not covered by E2E, and copying questions in `QuestionLibraryPage.tsx` (`handleCopyToQuiz`) drops `MediaAssetRecord` ownership.             |
| **Studio: Interactive Quiz Preview**                                                                             | Implemented but insufficiently tested     | `apps/studio/src/components/editor/QuizPreviewModal.tsx`                                                                                                 | Simulates timer, scoring, and themes (`getQuizTheme`), but no dedicated automated UI test.                                                                                                             |
| **Studio: `.quizx` Export & Import**                                                                             | Implemented and verified                  | `apps/studio/src/services/quiz-repository.ts` (`exportQuizPackage`, `parseQuizPackageFile`, `saveImportedPackage`), `tests/e2e/studio-to-viewer.spec.ts` | Round-trip export and import verified in unit & E2E tests.                                                                                                                                             |
| **Studio: Draft vs. Ready lifecycle**                                                                            | Partially implemented                     | `apps/studio/src/app/editor-store.ts` (`saveNow` hardcodes `saveQuiz(quiz, true)`), `pages/DashboardPage.tsx` (`counts.total - counts.drafts`)           | Authored quizzes remain `isDraft: true` forever; "Ready to Export" metric on Dashboard is always 0 for created quizzes.                                                                                |
| **Studio: Question Library (cross-quiz reuse)**                                                                  | Partially implemented                     | `apps/studio/src/pages/QuestionLibraryPage.tsx` (`handleCopyToQuiz`)                                                                                     | Copies question text/options, but does not clone `mediaId` assets into the target quiz's `mediaAssets` or Dexie records.                                                                               |
| **Studio: Offline authoring (without internet)**                                                                 | Partially implemented                     | `apps/studio/index.html` (Google Fonts link), `apps/studio/vite.config.ts` (no PWA/service worker)                                                       | Works offline once loaded if cached, but lacks a Service Worker / PWA manifest and loads `Inter` from `fonts.googleapis.com`.                                                                          |
| **Viewer: Offline `.quizx` open (Picker, Drag-drop, CLI/Double-click)**                                          | Implemented but insufficiently tested     | `apps/viewer/src/app/App.tsx`, `services/viewer-bridge.ts`, `services/drag-drop.ts`, `src-tauri/tauri.conf.json`                                         | Web file picker tested in E2E; Tauri native `open_quizx_file`, `get_startup_file`, and OS `.quizx` file association require Windows Tauri runtime verification.                                        |
| **Viewer: Individual & Team Modes**                                                                              | Implemented but insufficiently tested     | `apps/viewer/src/screens/ModeSelectionScreen.tsx`, `game-engine/game-store.ts`, `screens/LeaderboardScreen.tsx`                                          | Turn-based rotation across up to 8 players/teams works in store, but lacks multi-player/team E2E tests.                                                                                                |
| **Viewer: Self-Paced Mode**                                                                                      | Partially implemented                     | `apps/viewer/src/game-engine/game-store.ts` (`jumpToQuestionSelfPaced`), `screens/GameplayScreen.tsx`                                                    | Mode can be selected, and `jumpToQuestionSelfPaced` exists in Zustand store, but `GameplayScreen.tsx` has no question navigator, previous-question button, or self-paced review UI.                    |
| **Viewer: Deterministic & Time-Bonus Scoring**                                                                   | Implemented and verified                  | `packages/game-core/src/scoring.ts`, `apps/viewer/src/viewer.test.tsx`                                                                                   | Core scoring engine implemented; Viewer `viewer.test.tsx` tests full roundtrip with `timeBonusScoring: false`.                                                                                         |
| **Viewer: Local SQLite Session History & CSV Export**                                                            | Implemented but insufficiently tested     | `apps/viewer/src/screens/SessionHistoryScreen.tsx`, `ResultsScreen.tsx`, `services/viewer-bridge.ts`, `src-tauri/src/db.rs`                              | Browser `localStorage` fallback exists alongside Tauri SQLite commands; no E2E test for Session History or CSV export.                                                                                 |
| **Viewer: Fullscreen Presentation Mode**                                                                         | Documented but not implemented            | `docs/PRD.md` (§2.10), `docs/ROADMAP.md`, `packages/shared-types/src/i18n.ts` (`viewer.fullscreen`)                                                      | Zero fullscreen toggle, F11/fullscreen API, or Tauri `setFullscreen` call in `apps/viewer`.                                                                                                            |
| **Viewer: 5 Data-Driven Themes**                                                                                 | Documented but not implemented            | `docs/PRD.md` (§2.4), `packages/shared-types/src/themes.ts`, `apps/viewer/src/**`                                                                        | Studio configures and previews themes, but Viewer never imports `getQuizTheme` or applies theme tokens.                                                                                                |
| **Viewer: Quiz Settings Enforcement** (`shuffleAnswers`, `showCorrectAnswer`, `showExplanation`, `soundEnabled`) | Documented but not implemented            | `apps/studio/src/components/editor/QuizSettingsPanel.tsx`, `apps/viewer/src/screens/GameplayScreen.tsx`                                                  | All 4 settings are authored in Studio and stored in `quiz.json`, but completely ignored in Viewer.                                                                                                     |
| **Bilingual Localization (`en` / `az`)**                                                                         | Partially implemented                     | `packages/shared-types/src/i18n.ts`, `apps/studio/src/pages/DashboardPage.tsx`, `apps/viewer/src/screens/HomeScreen.tsx`                                 | `TRANSLATIONS` dictionary is complete for both Studio and Viewer, but Viewer never uses `TRANSLATIONS` (despite having an `AZ/EN` button), and Studio's Dashboard/Editor are mostly hardcoded English. |
| **Answer Key / Printable Quiz Export**                                                                           | Missing                                   | —                                                                                                                                                        | Teachers in low-tech classrooms often need a printable/PDF handout or answer key fallback; not in MVP.                                                                                                 |
| **Windows SmartScreen / Code Signing**                                                                           | Documented but not implemented (Post-MVP) | `docs/ROADMAP.md`                                                                                                                                        | Correctly scoped to post-MVP, but impacts real-world school PC adoption (Windows Defender warnings).                                                                                                   |

---

## 3. Detailed Audit Findings

### Finding P-01: Fullscreen Presentation Mode Is Documented in PRD & Roadmap but Missing in Viewer

- **Evidence:** `docs/PRD.md` (line 20: _"fullscreen Presentation Mode"_); `docs/ROADMAP.md` (line 8: _"fullscreen Presentation Mode"_); `packages/shared-types/src/i18n.ts` (`viewer.fullscreen`); `apps/viewer/src/screens/GameplayScreen.tsx` (no fullscreen toggle or `requestFullscreen` / Tauri window API); `apps/viewer/src-tauri/tauri.conf.json` (`"fullscreen": false`).
- **Description:** Classroom projection is a primary use case for Quizora Viewer, yet there is no Presentation Mode toggle, fullscreen button, or `F11` shortcut in Viewer.
- **Impact:** Teachers projecting onto a classroom smartboard or projector see window chrome/titlebars and standard desktop sizing rather than a distraction-free presentation view.
- **Severity:** **High** (Core PRD promise unfulfilled).
- **Recommended Solution:** Add a Presentation / Fullscreen toggle button in `GameplayScreen.tsx` (and `HomeScreen.tsx` / `QuizPreviewPanel.tsx`) using Tauri's `getCurrentWindow().setFullscreen(...)` when in Tauri runtime and `document.documentElement.requestFullscreen()` in browser fallback, plus `F11` keyboard shortcut.
- **Dependencies:** `@tauri-apps/api/window` (and matching Tauri capability permission in `src-tauri/capabilities/`).
- **Validation Approach:** Manual verification in Windows Tauri build + Playwright E2E test asserting `fullscreenElement` or toggle state in web mode.

---

### Finding P-02: Studio Quiz Themes & Gameplay Settings Are Ignored by Viewer

- **Evidence:** `apps/studio/src/components/editor/QuizSettingsPanel.tsx` configures `theme.id`, `shuffleAnswers`, `showCorrectAnswer`, `showExplanation`, and `soundEnabled`; `apps/studio/src/components/editor/QuizPreviewModal.tsx` (line 31) applies `getQuizTheme(quiz.settings.theme?.id)`; `apps/viewer/src/screens/GameplayScreen.tsx` and `apps/viewer/src/game-engine/game-store.ts` **never reference** `getQuizTheme`, `shuffleAnswers`, `showCorrectAnswer`, `showExplanation`, or `soundEnabled`.
- **Description:** There is a broken product contract between Studio and Viewer. A teacher who selects the `midnight` or `classroom` theme for projector readability, enables `shuffleAnswers`, or disables `showCorrectAnswer` / `showExplanation` (e.g., for an assessment) sees those settings work in Studio Preview, only to have them silently ignored in Quizora Viewer.
- **Impact:** Loss of teacher trust ("What I configured in Studio doesn't happen in class"), and inability to run formative assessments without revealing answers immediately.
- **Severity:** **High**.
- **Recommended Solution:**
  1. Apply `getQuizTheme(pkg.quiz.settings.theme?.id)` CSS custom properties at the root of `QuizPreviewPanel`, `GameplayScreen`, `LeaderboardScreen`, and `ResultsScreen`.
  2. Respect `shuffleAnswers` once per question when entering `question` phase (preserving option IDs so scoring remains deterministic).
  3. Gate `QuestionReveal` / feedback banner on `quiz.settings.showCorrectAnswer` and explanation block on `quiz.settings.showExplanation`.
  4. Either implement lightweight Web Audio API chimes for `soundEnabled` or clearly mark sound as a future toggle if deferred.
- **Dependencies:** `@quizora/shared-types` (`getQuizTheme`), `apps/viewer/src/game-engine/game-store.ts`.
- **Validation Approach:** Add assertions in `apps/viewer/src/viewer.test.tsx` verifying `shuffleAnswers`, `showCorrectAnswer: false`, and `showExplanation: false`, plus theme token application on `GameplayScreen`.

---

### Finding P-03: Bilingual Localization (`en` / `az`) Is Incomplete in Studio and Unwired in Viewer

- **Evidence:** `packages/shared-types/src/i18n.ts` defines full `en` and `az` dictionaries for `dashboard`, `editor`, and `viewer`. However:
  - `apps/viewer/src/screens/HomeScreen.tsx` (lines 48–53) renders an `AZ`/`EN` toggle button and updates `useViewerStore().locale`, but **no file in `apps/viewer/src` imports `getTranslations` or `TRANSLATIONS`**.
  - `apps/studio/src/pages/DashboardPage.tsx`, `apps/studio/src/components/editor/EditorLayout.tsx`, `QuizCard.tsx`, `QuizSettingsPanel.tsx`, and `QuizPreviewModal.tsx` contain hardcoded English strings instead of using `useI18nStore().t`.
- **Description:** Selecting Azerbaijani (`az`) in Studio Settings or clicking `AZ` in Viewer leaves most of the UI in English. In Viewer, the toggle button is effectively a no-op visually.
- **Impact:** Breaks localized classroom adoption in Azerbaijan (one of Quizora's explicit target languages) and creates a jarring mixed-language experience.
- **Severity:** **High**.
- **Recommended Solution:** Create a `useViewerI18n` helper in `apps/viewer` wired to `useViewerStore((s) => s.locale)` and `getTranslations(locale)`, replace hardcoded strings in all 7 Viewer screens, and finish wiring `useI18nStore().t` across Studio's `DashboardPage`, `QuizCard`, and `EditorLayout` components.
- **Dependencies:** `packages/shared-types/src/i18n.ts`.
- **Validation Approach:** Render tests in `studio.test.tsx` and `viewer.test.tsx` switching locale to `'az'` and asserting key headings/buttons render in Azerbaijani.

---

### Finding P-04: Studio "Draft" vs. "Ready to Export" Lifecycle Is Broken

- **Evidence:** `apps/studio/src/app/editor-store.ts` (line 328: `await saveQuiz(quiz, true)`); `apps/studio/src/pages/DashboardPage.tsx` (line 84: `counts.total - counts.drafts`); `apps/studio/src/components/quiz/QuizCard.tsx` (lines 145–150: displays `Draft` vs `Ready` badge based on `record.isDraft`).
- **Description:** Every autosave and manual save in `EditorLayout` hardcodes `isDraft = true`. Even after a teacher completes a valid quiz and exports it to `.quizx`, the quiz card still displays `Draft` and Dashboard's "Ready to Export" count remains `0`.
- **Impact:** Confuses teachers ("Why does my finished quiz still say Draft?"), and makes the Dashboard's "Ready to Export" stat misleading.
- **Severity:** **Medium**.
- **Recommended Solution:** In `saveNow()` (or `exportQuizPackage()`), run `checkQuizReadiness(quiz)` and automatically promote `isDraft = false` (status `'ready'`) when the quiz passes readiness validation (or add an explicit "Mark as Ready" status indicator in `EditorLayout` that shows readiness errors if incomplete).
- **Dependencies:** `@quizora/quiz-schema` (`checkQuizReadiness`).
- **Validation Approach:** Unit test in `studio.test.tsx` verifying a valid quiz transitions from `isDraft: true` to `isDraft: false` when marked ready or exported.

---

### Finding P-05: Self-Paced Mode Lacks Self-Paced Navigation & Review Controls

- **Evidence:** `apps/viewer/src/game-engine/game-store.ts` (lines 288–303: `jumpToQuestionSelfPaced(index)`); `apps/viewer/src/screens/GameplayScreen.tsx` (never calls `jumpToQuestionSelfPaced`, no question progress pills or Previous button).
- **Description:** Self-paced mode currently behaves identically to single-player Individual mode (linear forward-only progression with per-question timers), except it skips the Leaderboard screen.
- **Impact:** Students or teachers using Self-Paced mode cannot jump between questions, review previous answers, or pace themselves freely.
- **Severity:** **Medium**.
- **Recommended Solution:** When `gameMode === 'self_paced'`, render a compact question-index strip (`1..N`) in `GameplayScreen.tsx` wired to `jumpToQuestionSelfPaced`, and consider optional untimed / total-session timer behavior for self-paced study.
- **Dependencies:** `apps/viewer/src/game-engine/game-store.ts`.
- **Validation Approach:** Component test in `viewer.test.tsx` starting a `self_paced` session and navigating non-linearly between questions.

---

### Finding P-06: Question Library Cross-Quiz Copy Drops Media References

- **Evidence:** `apps/studio/src/pages/QuestionLibraryPage.tsx` (lines 59–74: `handleCopyToQuiz`).
- **Description:** `handleCopyToQuiz` clones the `Question` object with a new `id`, but if the source question has `mediaId`, it does not copy the `MediaAssetRecord` in IndexedDB to the target `quizId` or append the `MediaAsset` metadata to `targetRecord.quiz.mediaAssets`.
- **Impact:** Copying an `image_question` (or any question with audio/video/image) from one quiz to another produces a broken media reference and fails `exportQuizPackage` or renders a missing image in Viewer.
- **Severity:** **Medium**.
- **Recommended Solution:** Extract a shared `copyQuestionToQuiz(sourceQuizId, question, targetQuizId)` helper in `quiz-repository.ts` that clones any referenced `MediaAssetRecord` (similar to `duplicateQuiz`) and updates `targetQuiz.mediaAssets`.
- **Dependencies:** `apps/studio/src/services/quiz-repository.ts`, `media-service.ts`.
- **Validation Approach:** Unit test in `studio.test.tsx` copying an `image_question` between two quizzes and verifying `exportQuizPackage` succeeds on the target quiz.

---

### Finding P-07: Studio Offline Authoring Has External Font Dependency & No PWA/Service Worker

- **Evidence:** `apps/studio/index.html` (lines 10–15: `<link href="https://fonts.googleapis.com/css2?family=Inter...">`); `apps/studio/vite.config.ts` (no service worker / offline precaching).
- **Description:** `docs/PRD.md` states teachers can author _"online (or locally in a browser)"_. While Quizora Studio stores data locally in IndexedDB, the web app itself cannot be opened offline on a teacher's laptop unless previously cached by the browser, and it makes an external request to Google Fonts on load.
- **Impact:** Teachers preparing quizzes in low-connectivity areas (e.g., on a train or in a school without Wi-Fi) cannot reliably open Studio from a bookmark without internet.
- **Severity:** **Low / Medium** (for offline-first positioning).
- **Recommended Solution:** Add `vite-plugin-pwa` (Workbox precaching for static assets) so Studio works offline after first visit, and self-host `Inter` (or rely on system font fallback cleanly without blocking).
- **Dependencies:** `apps/studio/vite.config.ts`, `apps/studio/package.json`.
- **Validation Approach:** Build Studio, serve locally, toggle browser offline mode in Playwright, and verify Studio loads and creates/exports a quiz.

---

## 4. Target Audience, Personas & Workflow Analysis

### 4.1 Primary Personas

| Persona                                                                | Context & Constraints                                                                                                                               | Needs from Quizora                                                                                                                                                                        | Current Friction                                                                                                                                           |
| :--------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Classroom Teacher (Primary)** ("Leyla, Secondary School Teacher") | Teaches in a school with unreliable/no classroom Wi-Fi; uses a shared Windows 10/11 classroom PC + projector; prepares quizzes at home on a laptop. | Fast authoring, image/audio support, USB-portable `.quizx` file, double-click to open on classroom PC, big projector-readable text, Team mode for class engagement, CSV export of scores. | No fullscreen Presentation Mode; Viewer ignores chosen theme (e.g., `classroom`/`midnight`) and `AZ` language; all quizzes look like "Draft" on Dashboard. |
| **2. School IT / Lab Coordinator**                                     | Manages 15–30 Windows PCs in a computer lab; strict privacy/no-student-account policies; prefers offline installers.                                | Zero-account, zero-telemetry desktop app; clean `.quizx` file association; silent/offline NSIS/MSI installer; no external network calls.                                                  | Unsigned Windows installer triggers SmartScreen warnings (expected post-MVP, needs documentation/hash verification for IT).                                |
| **3. Individual Tutor / Self-Learner**                                 | Creates study decks for 1-on-1 tutoring or self-review.                                                                                             | Self-paced mode with question navigation, explanations, and answer-key review.                                                                                                            | Self-paced mode lacks question jump/review controls; `showExplanation` cannot actually be toggled off/on meaningfully in Viewer.                           |

### 4.2 "Create. Export. Play." Workflow Assessment

1. **Create (Studio):** Strongest part of the product. Zero-login entry, 6 question types, undo/redo, autosave, and interactive preview work smoothly. Minor friction around Draft/Ready status and Question Library media copying.
2. **Export (`.quizx`):** Clean, deterministic, single-file ZIP export with readiness validation (`checkQuizReadiness`). Teachers get immediate actionable errors if a question is incomplete.
3. **Play (Viewer):** Functional core loop (open `.quizx` -> preview -> select mode -> play -> results -> CSV), **but classroom polish lags behind Studio**: missing fullscreen, ignored themes, ignored `AZ` translations, and ignored gameplay settings (`shuffleAnswers`, `showCorrectAnswer`, `showExplanation`).

---

## 5. Competitive Landscape (Offline / Local-First & Classroom Quiz Tools)

| Competitor                                  | Model                            | Strengths                                                      | Weaknesses vs. Quizora's Niche                                                                                                                 | Quizora's Differentiation                                                                                         |
| :------------------------------------------ | :------------------------------- | :------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| **Kahoot! / Quizizz / Blooket**             | Cloud SaaS + Student Smartphones | Huge public library, live mobile multiplayer, gamified polish. | **Requires reliable internet + student devices + accounts**; blocked or unusable in offline/low-connectivity classrooms or phone-free schools. | **100% offline classroom playback** on a single Windows PC/projector; zero accounts or student phones required.   |
| **PowerPoint / Google Slides**              | Local/Cloud Presentation         | Universal, offline-capable, teachers already know it.          | Manual slide-by-slide authoring, no built-in timer/scoring/leaderboard/team rotation/CSV results.                                              | **Purpose-built quiz engine** with 6 interactive question types, automatic time-bonus scoring, and CSV analytics. |
| **Anki / Quizlet**                          | Flashcards / Spaced Repetition   | Great for individual self-study, offline decks (Anki).         | Not designed for live front-of-class team/projector play or multi-type classroom quizzes.                                                      | **Classroom-first** Individual & Team modes + structured `.quizx` package format.                                 |
| **iSpring / Hot Potatoes / Moodle Offline** | Legacy Desktop / LMS             | Offline HTML/SCORM export, rich question types.                | Dated UI, complex setup, heavy LMS/SCORM overhead.                                                                                             | **Modern, lightweight UX** with zero-install web Studio + single-file `.quizx` + clean Tauri Viewer.              |

**Strategic Takeaway:** Quizora's moat is **not** competing with Kahoot on cloud social features; it is owning the **"Zero-Internet, Zero-Account, Single-File Classroom Quiz"** workflow with modern UX and bilingual (`en`/`az`) support.

---

## 6. Realistic MVP Reassessment & Roadmap Proposal

### 6.1 MVP (v1.0.x) Stabilization — _Close the Studio-to-Viewer Contract_

Before building new major features, Quizora should ship a focused **v1.0.1 / v1.1** release that makes every promise in `docs/PRD.md` true:

1. **Viewer Presentation Mode:** Add fullscreen toggle + `F11` shortcut and projector-friendly typography scaling.
2. **Viewer Theme & Settings Parity:** Wire `getQuizTheme`, `shuffleAnswers`, `showCorrectAnswer`, `showExplanation`, and `soundEnabled` in `apps/viewer`.
3. **Complete `en`/`az` Localization:** Wire `TRANSLATIONS` in `apps/viewer` and remaining `apps/studio` pages (`DashboardPage`, `EditorLayout`, `QuizCard`).
4. **Studio Draft/Ready & Question Library Media Fix:** Auto-promote valid quizzes or provide Ready status toggle; fix `handleCopyToQuiz` media cloning.
5. **Self-Paced Mode UX:** Wire `jumpToQuestionSelfPaced` in `GameplayScreen.tsx`.

### 6.2 Next Release (v1.2) — _Teacher Ergonomics & Offline Resilience_

- **Studio Offline PWA:** Service worker precaching (`vite-plugin-pwa`) + self-hosted `Inter` font so teachers can author offline in-browser.
- **Printable Quiz / Answer Key Export:** Export a clean print/PDF view from Studio for paper backups.
- **Expanded E2E & Windows Runtime Verification:** Playwright E2E covering all 6 question types, Team mode, CSV export, and automated Tauri smoke tests on Windows.
- **Rich Classroom Turn Controls:** Optional "Pass / Skip Question" and "Reveal Answer Early" host controls in Viewer.

### 6.3 Long-Term Versions (v2.0+) — _Preserving Local-First Core_

- **v2.0 — Teacher-Hosted LAN Multiplayer:** Optional local Wi-Fi server embedded in Viewer so students can join via browser on local network _without internet or cloud accounts_.
- **v2.1 — Cross-Platform Viewer & Code Signing:** macOS / Linux Tauri builds + Windows Authenticode signing to eliminate SmartScreen friction in schools.
- **v2.2 — Optional Cloud Sync & Public `.quizx` Library:** Strictly opt-in cloud backup/sharing for teachers who want it, while keeping Studio & Viewer 100% functional without an account.

---

## 7. Recommended MVP Acceptance Criteria (Go / No-Go Checklist)

To consider Quizora v1.0 classroom-ready, the following acceptance criteria must pass:

1. **Roundtrip Integrity:** A quiz containing all 6 question types and embedded image/audio media created in Studio exports to `.quizx` and plays end-to-end in Windows Viewer with 0 console/runtime errors.
2. **Settings Parity:** Theme (`midnight`, `classroom`, etc.), `shuffleAnswers`, `showCorrectAnswer`, and `showExplanation` behave identically in Studio Preview and Viewer.
3. **Presentation Readiness:** Viewer supports toggling fullscreen Presentation Mode (`F11` / UI button) and remains readable from 5+ meters on a 1080p projector.
4. **Bilingual Completeness:** Switching between `en` and `az` translates 100% of navigation, dashboard, editor, and viewer gameplay labels.
5. **Offline Guarantee:** Windows Viewer installs and runs on an air-gapped Windows 10/11 PC with zero network requests, persists sessions to SQLite, and exports valid UTF-8 CSV reports.

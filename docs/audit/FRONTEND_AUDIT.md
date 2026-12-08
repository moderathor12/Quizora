# Quizora Frontend Engineering Audit

**Auditor:** Agent 03 — Frontend Engineering  
**Scope:** `apps/studio`, `apps/viewer`, `packages/ui`, `packages/shared-types`  
**Date:** 2026-12-08  
**Constraint:** Read-only audit; no source files, configs, or existing docs were modified.

---

## 1. Executive Summary

Both `apps/studio` (React 18 + TypeScript + Vite + React Router v6 + Zustand + Dexie) and `apps/viewer` (React 18 + TypeScript + Vite + Zustand + Tauri v2) compile cleanly with strict TypeScript (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`) and pass ESLint (`--max-warnings 0`) and existing unit tests.

However, the audit identified **16 actionable frontend engineering findings** across state management, i18n wiring, error handling, memory/lifecycle safety, duplicated logic, and bundle/runtime performance:

- **Critical / High (7):**
  - **FE-01 (High):** Broken autosave debouncing and in-flight dirty-state race in Studio `useEditorStore` (`apps/studio/src/app/editor-store.ts`), plus hardcoded `isDraft: true` overwriting ready status.
  - **FE-02 (High):** English/Azerbaijani localization (`TRANSLATIONS` in `@quizora/shared-types`) is completely unwired in `apps/viewer` and only partially wired in `apps/studio` (missing entirely on `DashboardPage` and the entire `EditorLayout` / `QuestionEditor` / `QuizSettingsPanel` tree).
  - **FE-03 (High):** `apps/viewer` ignores `quiz.settings.theme`, `shuffleAnswers`, `showCorrectAnswer`, and `showExplanation` during gameplay, and lacks UI for `self_paced` free navigation despite `jumpToQuestionSelfPaced` existing in `useGameStore`.
  - **FE-04 (High):** Zero React `ErrorBoundary` components in either `apps/studio` or `apps/viewer`, and unhandled async/Promise rejections in data loaders (`DashboardPage`, `MyQuizzesPage`, `QuizEditorPage`, `useGameStore.finishGame`, `App.tsx` startup check).
  - **FE-05 (High):** Blob URL memory leak in `MediaLibraryPage` (`apps/studio/src/pages/MediaLibraryPage.tsx`) due to stale closure in `useEffect` cleanup.
  - **FE-06 (High):** `QuestionLibraryPage.handleCopyToQuiz` and `editor-store.duplicateQuestion` shallow-clone questions, dropping media assets on cross-quiz copy and sharing nested option/pair references.
  - **FE-07 (Medium-High):** `HomeScreen` recent-quiz "Open" action in `apps/viewer` passes a bare filename in browser mode to `openQuizxByPath`, guaranteed to fail with `"File path opening requires desktop runtime."`, and parses `localStorage` synchronously on every render.
- **Medium / Low (9):** Unhandled timer/non-image media in `QuizPreviewModal`, unshuffled `matching_pairs` dropdown in `QuizPreviewModal`, `ConfirmDialog` missing Escape/focus management and `window.confirm`/`window.alert` usage, duplicated option-list editors and Blob URL resolution hooks, missing route/screen code splitting and `manualChunks` in `apps/viewer`, `bytes.slice().buffer` extra 200 MB memory allocation for media Blobs, `setTimeout` without unmount cleanup in `SettingsPage`, and React Router v6 future flag warnings / array-index keys.

---

## 2. Verification & Tooling Results

`pnpm` was not available on `PATH` in this shell, so each workspace package script was executed directly via `npm --prefix <pkg> run <script>` (read-only checks, no edits):

| Package                 | Command                                            | Exit Code | Result Summary                                                                                                                 |
| :---------------------- | :------------------------------------------------- | :-------: | :----------------------------------------------------------------------------------------------------------------------------- |
| `@quizora/shared-types` | `npm --prefix packages\shared-types run typecheck` |    `0`    | Passed (`tsc --noEmit`)                                                                                                        |
| `@quizora/ui`           | `npm --prefix packages\ui run typecheck`           |    `0`    | Passed (`tsc --noEmit`)                                                                                                        |
| `@quizora/studio`       | `npm --prefix apps\studio run typecheck`           |    `0`    | Passed (`tsc --noEmit`)                                                                                                        |
| `@quizora/viewer`       | `npm --prefix apps\viewer run typecheck`           |    `0`    | Passed (`tsc --noEmit`)                                                                                                        |
| `@quizora/studio`       | `npm --prefix apps\studio run lint`                |    `0`    | Passed (`eslint src --ext ts,tsx --report-unused-disable-directives --max-warnings 0`)                                         |
| `@quizora/viewer`       | `npm --prefix apps\viewer run lint`                |    `0`    | Passed (`eslint src --ext ts,tsx --report-unused-disable-directives --max-warnings 0`)                                         |
| `@quizora/shared-types` | `npm --prefix packages\shared-types run test`      |    `0`    | `1` test file, `2/2` tests passed                                                                                              |
| `@quizora/studio`       | `npm --prefix apps\studio run test`                |    `0`    | `1` test file, `3/3` tests passed (emits React Router v6 `v7_startTransition` and `v7_relativeSplatPath` future flag warnings) |
| `@quizora/viewer`       | `npm --prefix apps\viewer run test`                |    `0`    | `1` test file, `2/2` tests passed                                                                                              |

---

## 3. Architecture Overview

| Layer                    | `apps/studio`                                                                                               | `apps/viewer`                                                                       |
| :----------------------- | :---------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- |
| **Routing / Navigation** | `HashRouter` (`react-router-dom` v6) in `src/app/App.tsx`                                                   | State-driven screen/phase switching in `src/app/App.tsx` (`phase` + `screen`)       |
| **State Management**     | `useEditorStore` (Zustand + `subscribeWithSelector`), `useI18nStore`                                        | `useGameStore` (Zustand), `useViewerStore` (Zustand)                                |
| **Persistence**          | IndexedDB via Dexie (`src/services/database.ts`, `quiz-repository.ts`, `media-service.ts`)                  | Tauri IPC (`invoke`) with `localStorage` fallback (`src/services/viewer-bridge.ts`) |
| **Shared Packages**      | `@quizora/ui`, `@quizora/shared-types`, `@quizora/quiz-schema`, `@quizora/quizx-core`, `@quizora/game-core` | Same                                                                                |

---

## 4. Detailed Findings

### FE-01: Broken Autosave Debounce, In-Flight Dirty Race, and Hardcoded `isDraft: true`

- **Severity:** High
- **Evidence:** `apps/studio/src/app/editor-store.ts` (`useEditorStore.subscribe` lines 347–360; `saveNow` lines 323–334; `markSaved` line 337; `pushHistory` lines 51–60)
- **Description:**
  1. The autosave subscription watches only `(state) => state.isDirty`. Once `isDirty` transitions from `false` to `true`, subsequent edits keep `isDirty === true`, so the subscriber callback never fires again. Thus `autosaveTimer` is **not debounced** across keystrokes—it fires 1,200 ms after the _first_ edit while the user may still be typing.
  2. When `saveNow()` runs asynchronously, `markSaved()` unconditionally sets `isDirty: false`. Any edits made while `saveQuiz()` is in flight are silently marked clean and never autosaved until another edit occurs.
  3. `saveNow()` calls `saveQuiz(quiz, true)`, hardcoding `isDraft = true` even if the loaded quiz previously had `status: 'ready'` / `isDraft: false`.
  4. `pushHistory` records a snapshot on every single `onChange` character in `updateQuizMeta` / `updateQuestion`, filling the 40-entry undo stack in 40 keystrokes.
- **Impact:** Users lose recent edits during async saves, experience premature saves mid-typing, lose "Ready" status on quizzes whenever opened/saved in the editor, and lose meaningful undo history.
- **Recommended Solution:**
  - Subscribe to `state.quiz` (or a monotonic `revision` counter incremented on mutations) to properly debounce `AUTOSAVE_DELAY_MS`.
  - Capture `savingRevision = get().revision` before `await saveQuiz(...)` and in `markSaved(savingRevision)` only clear `isDirty` if `get().revision === savingRevision`.
  - Preserve draft/ready status (`const isDraft = quiz.status !== 'ready'` or explicitly track `isDraft` in `EditorState`).
  - Coalesce rapid text edits (e.g., 500 ms window or per-field blur/session) before pushing to `past`.
- **Dependencies:** `apps/studio/src/services/quiz-repository.ts` (`saveQuiz`).
- **Validation Approach:** Unit test in `apps/studio/src/studio.test.tsx` simulating rapid sequential `updateQuestion` calls (verifying timer resets), an in-flight `saveQuiz` followed by an edit (verifying `isDirty` remains `true`), and saving a `'ready'` quiz.

---

### FE-02: Incomplete & Disconnected EN/AZ Localization (`i18n`)

- **Severity:** High
- **Evidence:**
  - `packages/shared-types/src/i18n.ts` (`TRANSLATIONS.en` and `TRANSLATIONS.az`, 400 lines)
  - `apps/viewer/src/app/viewer-store.ts` (`locale`, `setLocale`) & `apps/viewer/src/screens/HomeScreen.tsx` (lines 48–53)
  - `apps/studio/src/pages/DashboardPage.tsx`, `apps/studio/src/components/editor/*`, `apps/studio/src/components/quiz/*`, `apps/studio/src/pages/NotFoundPage.tsx`
- **Description:**
  - In `apps/viewer`, `useViewerStore` stores and toggles `locale` (`'en' | 'az'`), but **`getTranslations` is never imported or called anywhere in `apps/viewer`**. Every screen (`HomeScreen`, `QuizPreviewPanel`, `ModeSelectionScreen`, `GameplayScreen`, `LeaderboardScreen`, `ResultsScreen`, `SessionHistoryScreen`, `App.tsx`) renders hardcoded English strings.
  - In `apps/studio`, `useI18nStore` is wired into `Sidebar` and `SettingsPage` and partially into `MyQuizzesPage`, `QuestionLibraryPage`, and `MediaLibraryPage`, while `DashboardPage` (despite `TRANSLATIONS[locale].dashboard` existing in `shared-types`), `NotFoundPage`, `QuizCard`, `ImportPreviewModal`, and all editor components (`EditorLayout`, `QuestionEditor`, `QuestionSettings`, `QuizSettingsPanel`, `MediaUploader`, `QuizPreviewModal`) remain hardcoded in English.
  - Several UI strings present in components (e.g., `MediaLibraryPage` empty state, `ImportPreviewModal` status, `QuizSettingsPanel` toggles, `QuestionLibraryPage` filters) do not yet have keys in `TranslationDictionary`.
- **Impact:** Switching language to Azerbaijani (`az`) leaves the entire Viewer and most of Studio in English, breaking bilingual support.
- **Recommended Solution:**
  - Add a `useT()` selector/hook in `apps/viewer/src/app/viewer-store.ts` returning `getTranslations(locale)`.
  - Extend `TranslationDictionary` in `packages/shared-types/src/i18n.ts` for any missing keys (`notFound`, `importModal`, `quizSettings`, `mediaLibrary`, `questionLibrary`, pluralization helpers).
  - Replace all hardcoded English strings in `apps/studio` and `apps/viewer` with dictionary lookups.
- **Dependencies:** `packages/shared-types/src/i18n.ts`.
- **Validation Approach:** Add a unit test verifying all keys in `TRANSLATIONS.en` and `TRANSLATIONS.az` are non-empty and render-test `HomeScreen` (Viewer) and `DashboardPage` (Studio) with `locale = 'az'` asserting Azerbaijani text appears.

---

### FE-03: Viewer Ignores `quiz.settings` (Theme, Shuffle Answers, Reveal Flags) & Missing Self-Paced UI

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src/screens/GameplayScreen.tsx` (`MCInput` lines 232–252, `MSInput` lines 273–308, `QuestionReveal` lines 403–484, explanation lines 192–196, `handleNext` lines 85–91)
  - `apps/viewer/src/game-engine/game-store.ts` (`jumpToQuestionSelfPaced` lines 288–303)
  - `packages/shared-types/src/themes.ts` (`getQuizTheme`)
- **Description:**
  1. `apps/viewer` never calls `getQuizTheme(pkg.quiz.settings.theme?.id)` or applies theme CSS variables, whereas `apps/studio`'s `QuizPreviewModal` does.
  2. `MCInput`, `MSInput`, and `QuestionReveal` do not honor `pkg.quiz.settings.shuffleAnswers`.
  3. `QuestionReveal` always reveals correct answers even when `pkg.quiz.settings.showCorrectAnswer === false`.
  4. `GameplayScreen` line 192 renders `question.explanation` whenever present, ignoring `pkg.quiz.settings.showExplanation === false`.
  5. `useGameStore` implements `jumpToQuestionSelfPaced(index)`, and `ModeSelectionScreen` offers `self_paced`, but `GameplayScreen` provides no question-strip/navigation UI and `handleNext` only advances linearly.
- **Impact:** Quiz settings configured by teachers in Studio have no effect in Viewer, and Self-Paced mode behaves identically to single-player Individual mode.
- **Recommended Solution:**
  - Apply `getQuizTheme(pkg.quiz.settings.theme?.id)` tokens to CSS custom properties on `GameplayScreen` (or Viewer root while a quiz is active).
  - Memoize shuffled option order per question in `MCInput`/`MSInput` when `pkg.quiz.settings.shuffleAnswers` is true.
  - Gate `QuestionReveal` highlighting on `pkg.quiz.settings.showCorrectAnswer` and explanation rendering on `pkg.quiz.settings.showExplanation`.
  - Render a question navigator bar in `GameplayScreen` when `gameMode === 'self_paced'` wired to `jumpToQuestionSelfPaced`.
- **Dependencies:** `packages/shared-types/src/themes.ts`, `@quizora/quiz-schema`.
- **Validation Approach:** Component tests in `apps/viewer/src/viewer.test.tsx` verifying theme variables, `showExplanation: false` hiding explanations, `showCorrectAnswer: false` hiding correct markers, and `self_paced` question jumping.

---

### FE-04: Missing React Error Boundaries & Unhandled Async Errors

- **Severity:** High
- **Evidence:**
  - `apps/studio/src/app/App.tsx`, `apps/studio/src/main.tsx`
  - `apps/viewer/src/app/App.tsx`, `apps/viewer/src/main.tsx`
  - `apps/studio/src/pages/DashboardPage.tsx` (lines 20–32), `MyQuizzesPage.tsx` (lines 32–40), `QuestionLibraryPage.tsx` (lines 25–37), `QuizEditorPage.tsx` (lines 12–32)
  - `apps/viewer/src/app/App.tsx` (lines 38–44), `HomeScreen.tsx` (lines 19–39), `game-store.ts` (`finishGame` lines 323–326)
- **Description:**
  - Neither `apps/studio` nor `apps/viewer` wraps its component tree in a React `ErrorBoundary`. Any runtime render error (e.g., malformed imported quiz data) crashes the entire app to a blank white screen.
  - Studio pages (`DashboardPage`, `MyQuizzesPage`, `QuestionLibraryPage`, `MediaLibraryPage`, `QuizEditorPage`) use `try { ... } finally { setLoading(false); }` with no `catch` block and no error banner/retry UI.
  - Viewer `App.tsx` (`checkStartupQuizxFile`) does not catch rejections and does not call `setLoadError` if `openQuizxByPath` returns an invalid package. `HomeScreen.handleOpen`/`handleReopen` lack `try/finally` around `setLoading(false)`. `useGameStore.finishGame` awaits `saveSessionResults` without `try/catch`.
- **Impact:** Storage/IPC errors or unexpected component exceptions leave users stuck on infinite spinners, empty states, or blank screens with no recovery path.
- **Recommended Solution:**
  - Add a shared `ErrorBoundary` component in `packages/ui` with a reset/reload action and wrap both `App` roots.
  - Add `error` state + inline error/retry banners to Studio list/editor pages and wrap `useGameStore.finishGame` / `HomeScreen` handlers in `try/catch/finally`.
- **Dependencies:** `packages/ui`.
- **Validation Approach:** Render-test `ErrorBoundary` with a throwing child component; test `DashboardPage` / `HomeScreen` with mocked rejecting repository/bridge calls.

---

### FE-05: Blob URL Memory Leak in `MediaLibraryPage`

- **Severity:** High
- **Evidence:** `apps/studio/src/pages/MediaLibraryPage.tsx` (`load` and `useEffect`, lines 13–35)
- **Description:**
  `useEffect` registers a cleanup closure on mount (`[]`) that iterates `Object.values(urls)`. Because `urls` is `{}` on initial render, the cleanup closure captures an empty object and **never revokes any created Blob URLs** on unmount. Additionally, `handleDelete` removes the record from state without revoking its Blob URL.
- **Impact:** Every visit to `MediaLibraryPage` leaks Blob URLs backed by IndexedDB image buffers in browser memory for the lifetime of the tab.
- **Recommended Solution:** Store created URLs in a `useRef<string[]>([])` (or track previous `urls` state in a ref) and revoke all URLs in the `useEffect` cleanup and before replacing `urls` on reload/delete.
- **Dependencies:** None.
- **Validation Approach:** Spy on `URL.revokeObjectURL` in a Vitest render/unmount test for `MediaLibraryPage`.

---

### FE-06: Shallow Question Cloning Drops Media on Copy & Shares Nested References

- **Severity:** High
- **Evidence:**
  - `apps/studio/src/pages/QuestionLibraryPage.tsx` (`handleCopyToQuiz`, lines 59–74)
  - `apps/studio/src/app/editor-store.ts` (`duplicateQuestion`, lines 202–225)
- **Description:**
  - In `QuestionLibraryPage.handleCopyToQuiz`, `{ ...source, id: uuidv4(), order: ... }` copies `source.mediaId` to the target quiz without copying the `MediaAsset` metadata into `targetRecord.quiz.mediaAssets` or cloning the binary `MediaAssetRecord` in Dexie for the target `quizId`. Deleting the source quiz later deletes the `MediaAssetRecord`, breaking the copied question's media, and exporting the target quiz omits the asset from `.quizx`. Also hardcodes `saveQuiz(updatedQuiz, true)`.
  - In `editor-store.ts` (`duplicateQuestion`), shallow spread `{ ...original, id: uuidv4(), order: idx + 1 }` shares `options`, `acceptedAnswers`, and `pairs` array references and keeps identical option/pair `id`s.
- **Impact:** Copied questions from Question Library silently lose media on export or source-quiz deletion.
- **Recommended Solution:**
  - Extract a shared `cloneQuestionWithNewIds(question)` helper in `quiz-repository.ts` that deep-clones nested arrays and regenerates option/pair UUIDs.
  - When copying across quizzes in `QuestionLibraryPage`, clone the referenced `MediaAssetRecord` in `media-service.ts` (similar to `duplicateQuiz`) and append the new `MediaAsset` to `targetRecord.quiz.mediaAssets`.
- **Dependencies:** `apps/studio/src/services/quiz-repository.ts`, `apps/studio/src/services/media-service.ts`.
- **Validation Approach:** Unit test copying an `image_question` between two quizzes and verifying `mediaAssets` and `db.mediaAssets` contain a distinct cloned asset for the target quiz.

---

### FE-07: Viewer `HomeScreen` Recent Quizzes Broken in Browser Mode & Synchronous `localStorage` Read per Render

- **Severity:** Medium
- **Evidence:** `apps/viewer/src/screens/HomeScreen.tsx` (lines 17, 106–115); `apps/viewer/src/services/viewer-bridge.ts` (lines 142–155, 100–140)
- **Description:**
  - `HomeScreen` calls `const recent = getRecentQuizzes();` directly in the render body, running `localStorage.getItem` + `JSON.parse` on every render.
  - `openQuizxFromBuffer(buf, file.name)` records `filePath: file.name` into recent quizzes. In browser mode, `HomeScreen` renders an "Open" button for every entry with `entry.filePath`, which calls `openQuizxByPath(file.name)` and immediately fails with `"File path opening requires desktop runtime."`
- **Impact:** Clicking "Open" on any recent quiz in browser/web preview mode always produces an error.
- **Recommended Solution:** Memoize/state-load `recent` via `useEffect` (or store in `useViewerStore`), only set `filePath` in `recordRecentQuiz` when an actual filesystem path is known (Tauri), and hide/disable the "Open" button when `!isTauriEnvironment()` or `!entry.filePath`.
- **Dependencies:** `apps/viewer/src/services/viewer-bridge.ts`.
- **Validation Approach:** Render `HomeScreen` in jsdom (non-Tauri) with a recent entry from `openQuizxFromBuffer` and verify it does not render a broken "Open" button.

---

### FE-08: `QuizPreviewModal` Media Type Bug, Unhandled Timer Expiry, and Unshuffled Matching Options

- **Severity:** Medium
- **Evidence:** `apps/studio/src/components/editor/QuizPreviewModal.tsx` (lines 49–66, 314–320, 473–477)
- **Description:**
  1. Lines 314–319 always render `<img src={mediaUrl} ... />` for `question.mediaId`, even when the attached media is audio or video (unlike `MediaUploader` and `GameplayScreen`, which inspect `mediaInfo.type`).
  2. When `remainingSeconds` reaches `0` (lines 57–60), the interval clears without auto-submitting or locking the question.
  3. In `matching_pairs` (lines 473–477), the `<select>` options render `question.pairs` in the exact same order as the left column.
  4. `shuffleQuestions` and `shuffleAnswers` settings are ignored in preview.
- **Impact:** Audio/video questions render broken `<img>` tags in preview, and matching pairs are trivially pre-aligned.
- **Recommended Solution:** Fetch `{ url, type }` (via `getMediaRecord` + `createMediaPreviewUrl`) and render `<img>`, `<audio>`, or `<video>` accordingly; auto-submit on timer expiry; memoize shuffled `pairs` rights and shuffled options when `shuffleAnswers` is enabled.
- **Dependencies:** `apps/studio/src/services/media-service.ts`.
- **Validation Approach:** Unit/component test for `QuizPreviewModal` with audio/video `MediaAsset` and `matching_pairs`.

---

### FE-09: Modals Lack Escape Key & Focus Management; Native `window.confirm` / `window.alert` Usage

- **Severity:** Medium
- **Evidence:**
  - `packages/ui/src/ConfirmDialog.tsx` (lines 12–110) — never imported anywhere in `studio` or `viewer`
  - `apps/studio/src/components/editor/QuizSettingsPanel.tsx`, `QuizPreviewModal.tsx`, `ImportPreviewModal.tsx`
  - `window.confirm` / `confirm` / `window.alert`: `QuizCard.tsx` (lines 50, 71), `QuestionEditor.tsx` (line 42), `MediaLibraryPage.tsx` (line 38), `MyQuizzesPage.tsx` (line 59), `SessionHistoryScreen.tsx` (line 26)
- **Description:**
  - `ConfirmDialog` exists in `@quizora/ui` but is unused; instead, both apps call blocking browser `window.confirm()` and `window.alert()`.
  - `ConfirmDialog` and all Studio modal/drawer dialogs (`QuizSettingsPanel`, `QuizPreviewModal`, `ImportPreviewModal`) lack `Escape`-to-close handlers and focus restoration/trapping.
- **Impact:** Poor keyboard accessibility and inconsistent, blocking native browser dialogs.
- **Recommended Solution:** Add `Escape` key handling and initial focus / focus restoration to `ConfirmDialog` and a shared `Modal` wrapper in `@quizora/ui`, and replace all `window.confirm`/`window.alert` calls with `ConfirmDialog` and inline/toast error banners.
- **Dependencies:** `packages/ui/src/ConfirmDialog.tsx`.
- **Validation Approach:** Testing-Library keyboard test (`userEvent.keyboard('{Escape}')`) on `ConfirmDialog` and modals.

---

### FE-10: Duplicated Logic Across Components (Option Editors, Blob URL Loaders, File Pickers, `.quizx` Download)

- **Severity:** Medium
- **Evidence:**
  - `apps/studio/src/components/editor/QuestionEditor.tsx`: `MultipleChoiceEditor` (lines 149–224) and `ImageQuestionEditor` (lines 338–429) duplicate identical `addOption`, `updateOption`, `removeOption`, and option-list JSX.
  - `apps/viewer/src/screens/GameplayScreen.tsx` (lines 38–60) and `QuizPreviewPanel.tsx` (lines 11–32) duplicate identical `pkg.assets` -> `Blob` -> `URL.createObjectURL` -> `URL.revokeObjectURL` logic.
  - `apps/studio/src/pages/DashboardPage.tsx` (lines 40–50) and `MyQuizzesPage.tsx` (lines 74–83) duplicate hidden `<input type="file" accept=".quizx">` creation; `QuizCard.tsx` (lines 62–69) and `EditorLayout.tsx` (lines 137–144) duplicate `.quizx` Blob download triggers.
  - `apps/studio/src/components/editor/QuestionSettings.tsx` (lines 70–81) and `QuestionEditor.tsx` (`FillInTheBlankEditor`, lines 487–497) duplicate the `Case sensitive` checkbox.
- **Impact:** Increases maintenance cost and causes fixes (like media type handling or Blob memory optimization) to diverge between copies.
- **Recommended Solution:**
  - Extract `<ChoiceOptionsEditor>` in `QuestionEditor.tsx` shared by `MultipleChoiceEditor` and `ImageQuestionEditor`.
  - Extract `usePackageMediaUrl(pkg, mediaId)` hook in `apps/viewer/src/services/`.
  - Extract `downloadQuizxBlob(buffer, title)` and `pickQuizxFile()` helpers in `apps/studio`.
  - Keep `caseSensitive` in one place (`QuestionSettings` or `FillInTheBlankEditor`).
- **Dependencies:** Local to each app.
- **Validation Approach:** Existing typecheck, lint, and unit tests pass after extraction.

---

### FE-11: Bundle Splitting & Frontend Performance Gaps

- **Severity:** Medium
- **Evidence:**
  - `apps/studio/src/app/App.tsx` (lines 3–10) & `apps/studio/src/components/editor/EditorLayout.tsx` (line 29)
  - `apps/viewer/vite.config.ts` (lines 17–20)
  - `apps/viewer/src/screens/GameplayScreen.tsx` (line 53) & `QuizPreviewPanel.tsx` (line 26)
- **Description:**
  1. `apps/studio/src/app/App.tsx` eagerly imports all 7 route pages (`DashboardPage`, `MyQuizzesPage`, `QuestionLibraryPage`, `MediaLibraryPage`, `QuizEditorPage`, `SettingsPage`, `NotFoundPage`), and `EditorLayout` eagerly imports `QuizPreviewModal` (which pulls `@quizora/game-core`).
  2. `apps/viewer/vite.config.ts` defines no `rollupOptions.output.manualChunks` (unlike `apps/studio/vite.config.ts`), bundling React, Zustand, Lucide, and `quizx-core`/`jszip` into a single chunk.
  3. In `GameplayScreen.tsx` and `QuizPreviewPanel.tsx`, `new Blob([bytes.slice().buffer], { type: asset.mimeType })` copies the entire `Uint8Array` before creating the `Blob`. For a 200 MB video (the max allowed by `MAX_VIDEO_SIZE_BYTES`), this allocates an unnecessary 200 MB duplicate buffer in RAM.
- **Impact:** Larger initial JS parse/load time and unnecessary peak RAM usage when playing quizzes with large audio/video assets.
- **Recommended Solution:**
  - Use `React.lazy` + `Suspense` for secondary Studio routes (`QuizEditorPage`, `QuestionLibraryPage`, `MediaLibraryPage`, `SettingsPage`) and `QuizPreviewModal`.
  - Add `manualChunks` (`vendor`, `icons`, `quizx`) to `apps/viewer/vite.config.ts`.
  - Construct Blobs directly from `bytes` (`new Blob([bytes as BlobPart], ...)` or slice only if `byteOffset !== 0 || byteLength !== bytes.buffer.byteLength`).
- **Dependencies:** None.
- **Validation Approach:** Run `vite build` for both apps and inspect `dist/assets` chunk sizes.

---

### FE-12: Uncleaned `setTimeout` & Missing Cleanup on Unmount in `SettingsPage`

- **Severity:** Low
- **Evidence:** `apps/studio/src/pages/SettingsPage.tsx` (line 19)
- **Description:** `handleSaveProfile` calls `setTimeout(() => setSavedNotice(false), 2000)` without storing or clearing the timer on unmount or repeated submissions.
- **Impact:** Minor state-update-after-unmount / overlapping timer flicker on rapid saves.
- **Recommended Solution:** Store timer ID in a `useRef` and clear it in a `useEffect` cleanup and before scheduling a new timeout.
- **Dependencies:** None.
- **Validation Approach:** Unit test rapid form submits and unmount in `SettingsPage`.

---

### FE-13: `DashboardPage` Delete Handler Doesn't Update `drafts` Count

- **Severity:** Low
- **Evidence:** `apps/studio/src/pages/DashboardPage.tsx` (lines 145–148)
- **Description:** `onDelete` updates `setCounts((c) => ({ ...c, total: c.total - 1 }))` without decrementing `c.drafts` when `record.isDraft` is `true`.
- **Impact:** Dashboard "Drafts" and "Ready to Export" stat cards show stale counts immediately after deleting a draft quiz until page reload.
- **Recommended Solution:** Decrement `drafts: record.isDraft ? Math.max(0, c.drafts - 1) : c.drafts`.
- **Dependencies:** None.
- **Validation Approach:** Component test deleting a draft `QuizRecord` on `DashboardPage`.

---

### FE-14: Unhandled Rejection & Silent Failure on Non-`.quizx` Drop in Viewer `drag-drop.ts`

- **Severity:** Low
- **Evidence:** `apps/viewer/src/services/drag-drop.ts` (lines 19–26)
- **Description:** `onDropEvt` silently returns if `!file.name.endsWith('.quizx')` and does not wrap `await file.arrayBuffer()` in `try/catch`.
- **Impact:** Users dropping an unsupported file get zero feedback.
- **Recommended Solution:** Pass an error callback (or call `setLoadError`) when a non-`.quizx` file is dropped or `arrayBuffer()` fails.
- **Dependencies:** `apps/viewer/src/app/viewer-store.ts`.
- **Validation Approach:** Dispatch a synthetic `drop` event with a `.txt` file in `viewer.test.tsx` and assert error message is shown.

---

### FE-15: Array Index Used as React `key` in Editable Lists

- **Severity:** Low
- **Evidence:**
  - `apps/studio/src/components/editor/QuestionEditor.tsx` (`FillInTheBlankEditor`, line 464)
  - `apps/viewer/src/screens/ModeSelectionScreen.tsx` (lines 117, 150)
- **Description:** Editable lists where items can be removed (`acceptedAnswers`, `playerNames`, `teamNames`) use array index `i` / `idx` as `key`.
- **Impact:** Removing an intermediate item can cause React to reuse DOM/input state on the wrong row.
- **Recommended Solution:** Track stable client-side IDs (or `{ id, value }` objects) for editable rows.
- **Dependencies:** None.
- **Validation Approach:** Remove middle item in list and verify remaining inputs retain their exact values.

---

### FE-16: React Router v6 Future Flag Warnings & Design Token Duplication

- **Severity:** Low
- **Evidence:**
  - `apps/studio/src/app/App.tsx` (`HashRouter`, line 25) — observed in `vitest run` stderr: `v7_startTransition` and `v7_relativeSplatPath` warnings
  - `apps/studio/src/styles/tokens.css` vs `apps/viewer/src/styles/tokens.css` (divergent token sets and values, e.g., `--color-primary-subtle`: `#eff4ff` vs `#eef3ff`, `--radius-md`: `8px` vs `10px`)
- **Description:**
  - `HashRouter` lacks v7 `future={{ v7_startTransition: true, v7_relativeSplatPath: true }}` flags, producing noisy warnings in test runs.
  - `tokens.css` is duplicated and slightly drifted between `apps/studio` and `apps/viewer`, and `packages/ui` relies on fallback values for CSS variables (`var(--color-primary, #2459D6)`).
- **Impact:** Test log noise and subtle visual/spacing drift between Studio and Viewer.
- **Recommended Solution:** Opt into React Router v7 future flags on `HashRouter` and extract shared base CSS tokens into `packages/ui/src/tokens.css` imported by both apps.
- **Dependencies:** `packages/ui`.
- **Validation Approach:** Run `npm --prefix apps\studio run test` and verify future flag warnings are eliminated.

---

## 5. Prioritized Remediation Roadmap

1. **Phase 1 — Data Integrity & Stability (Immediate):**
   - Fix `useEditorStore` autosave debouncing, in-flight `isDirty` race, and `isDraft` preservation (**FE-01**).
   - Fix `QuestionLibraryPage` media cloning and `duplicateQuestion` deep cloning (**FE-06**).
   - Fix `MediaLibraryPage` Blob URL memory leak (**FE-05**).
   - Add `ErrorBoundary` and `try/catch` error states across Studio pages and Viewer async handlers (**FE-04**, **FE-14**).
2. **Phase 2 — Feature Parity & Localization:**
   - Wire `@quizora/shared-types` `TRANSLATIONS` across all of `apps/viewer` and remaining `apps/studio` screens (**FE-02**).
   - Apply `quiz.settings` (`theme`, `shuffleAnswers`, `showCorrectAnswer`, `showExplanation`) and add `self_paced` navigation UI in `apps/viewer` (**FE-03**).
   - Fix `HomeScreen` recent-quiz browser behavior (**FE-07**) and `QuizPreviewModal` media/matching/timer gaps (**FE-08**).
3. **Phase 3 — Accessibility, Maintainability & Performance:**
   - Upgrade `ConfirmDialog` + modal Escape/focus handling and remove `window.confirm`/`alert` (**FE-09**).
   - Deduplicate `ChoiceOptionsEditor`, `usePackageMediaUrl`, and file/download helpers (**FE-10**).
   - Add route/screen code splitting, `apps/viewer` `manualChunks`, and zero-copy Blob creation (**FE-11**), plus cleanup items (**FE-12**, **FE-13**, **FE-15**, **FE-16**).

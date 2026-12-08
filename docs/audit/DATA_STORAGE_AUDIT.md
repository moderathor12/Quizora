# Quizora — Storage & Data Architecture Audit

**Auditor:** AGENT 04 — Storage & Data Architecture  
**Scope:** `docs/DATA-MODEL.md`, `apps/studio` (Dexie/IndexedDB, repositories, media, autosave), `apps/viewer` (SQLite/Rust, Tauri IPC, TS bridge, localStorage fallback), `packages/quiz-schema`, `packages/quizx-core`, `packages/game-core`.  
**Constraint:** Read-only audit; no source files, configs, or existing docs were modified.

---

## 1. Executive Summary

Quizora uses a clean offline-first split:

- **Studio (`apps/studio`)** persists canonical `Quiz` documents, binary `MediaAssetRecord` blobs (`ArrayBuffer`), preferences, recent projects, and a singleton local profile in **IndexedDB via Dexie** (`QuizoraStudio` v1).
- **Viewer (`apps/viewer`)** opens `.quizx` archives (via Rust `zip` in Tauri or `JSZip` in browser) and persists gameplay sessions, participants, and question-level answers in **SQLite** (`quizora.db` via `rusqlite`), with a **`localStorage` fallback** for non-Tauri browser/test environments.

While the core architecture is well-suited for offline classroom use, this audit identified **2 Critical**, **6 High**, **6 Medium**, and **2 Low** severity issues across data integrity, SQLite round-tripping, autosave concurrency, media lifecycle, migrations, and quota/crash resilience.

### Top Risks

1. **Re-importing a `.quizx` package overwrites existing media assets** in Studio IndexedDB due to shared `mediaAsset.id` primary keys (`quiz-repository.ts`).
2. **Viewer SQLite `get_session_detail` returns zeroed accuracy/rank/counts and empty per-participant answers**, corrupting Session History display and CSV exports (`commands.rs`).
3. **Schema & readiness validation omit referential integrity** for `correctAnswerId`, `correctAnswerIds`, `option.mediaId`, duplicate IDs, and actual binary presence in IndexedDB.
4. **Autosave race condition** in `editor-store.ts` can silently clear `isDirty` and drop edits made while an async save is in flight.
5. **No SQLite or Quiz document migration runner**, no `QuotaExceededError` handling, and no workspace backup/restore mechanism.

---

## 2. Detailed Audit Findings

### Section A: Data Integrity & Referential Consistency

#### F-01: Re-importing a `.quizx` package collides on `mediaAsset.id` primary keys and corrupts existing quizzes

- **Severity:** Critical
- **Evidence:**
  - `apps/studio/src/services/quiz-repository.ts`: `saveImportedPackage` (lines 208–232)
  - `apps/studio/src/services/media-service.ts`: `storeImportedMediaAsset` (lines 104–121)
  - `apps/studio/src/services/database.ts`: `mediaAssets: 'id, quizId, type'` (line 65)
- **Description:** When `saveImportedPackage(pkg)` detects that `pkg.quiz.id` already exists in IndexedDB, it assigns a new `quiz.id` (`uuidv4()`), **but it does not regenerate `mediaAsset.id`s or remap `coverMediaId` / `question.mediaId` / `option.mediaId`**. It then calls `storeImportedMediaAsset(targetQuiz.id, asset, bytes)` which executes `db.mediaAssets.put({ id: asset.id, quizId, ... })`. Because `id` is the primary key of `mediaAssets`, `put()` overwrites the original quiz's media rows and reassigns their `quizId` to the newly imported quiz.
- **Impact:** Importing the same `.quizx` file twice (or two `.quizx` files derived from the same template) silently steals media ownership from the first quiz. Deleting the second quiz (`deleteQuiz`, which deletes `where('quizId').equals(id)`) permanently destroys the first quiz's images/audio/video.
- **Recommended Solution:**
  1. When `existing` is truthy in `saveImportedPackage`, generate a `mediaIdMap = new Map<string, string>()` (just like `duplicateQuiz`), assign fresh UUIDs to every `mediaAsset.id`, remap `coverMediaId`, `question.mediaId`, and `option.mediaId`, and regenerate `question.id`, `option.id`, and `pair.id` so the imported copy is completely independent.
  2. Wrap all `db.mediaAssets.put` calls and `db.quizzes.put` inside a single `db.transaction('rw', db.quizzes, db.mediaAssets, ...)`.
- **Dependencies:** `apps/studio/src/services/quiz-repository.ts`, `apps/studio/src/services/media-service.ts`.
- **Validation Approach:** Unit test with fake-indexeddb: import a `.quizx` with media twice, delete the second quiz, and assert the first quiz's `mediaAssets` records remain intact and readable.

---

#### F-02: Missing referential integrity validation for answer IDs, option media, and duplicate IDs

- **Severity:** High
- **Evidence:**
  - `packages/quiz-schema/src/quiz.schema.ts`: `MultipleChoiceQuestionSchema` (lines 67–74), `MultipleSelectQuestionSchema` (lines 83–92), `ImageQuestionSchema` (lines 95–104), `MatchingPairsQuestionSchema` (lines 124–127)
  - `packages/quiz-schema/src/validation.ts`: `checkQuizReadiness` (lines 80–120)
- **Description:**
  - `MultipleChoiceQuestionSchema` and `ImageQuestionSchema` only validate that `correctAnswerId` is a UUID, **not** that it exists in `question.options.map(o => o.id)`.
  - `MultipleSelectQuestionSchema` does not validate that every ID in `correctAnswerIds` exists in `question.options`.
  - Neither `QuizSchema` nor `checkQuizReadiness` checks for duplicate `question.id`, duplicate `option.id` within a question, duplicate `pair.id` within `matching_pairs`, or duplicate `mediaAsset.id` in `quiz.mediaAssets`.
  - `checkQuizReadiness` checks `question.mediaId` and `quiz.coverMediaId` against `quiz.mediaAssets`, but **ignores `option.mediaId`** (`AnswerOptionSchema.mediaId`).
- **Impact:** A quiz with a dangling `correctAnswerId` or duplicate `option.id` passes `validateQuiz`, `checkQuizReadiness`, and `.quizx` export, resulting in unanswerable questions or broken scoring during classroom gameplay.
- **Recommended Solution:**
  1. Add `.superRefine()` checks in `MultipleChoiceQuestionSchema`, `ImageQuestionSchema`, and `MultipleSelectQuestionSchema` verifying `correctAnswerId` / `correctAnswerIds` exist in `options` and that `options` IDs are unique.
  2. Add uniqueness checks in `MatchingPairsQuestionSchema` (`pair.id`) and `QuizSchema` (`question.id`, `mediaAsset.id`).
  3. Extend `checkQuizReadiness` to validate `option.mediaId` references against `quiz.mediaAssets`.
- **Dependencies:** `packages/quiz-schema/src/quiz.schema.ts`, `packages/quiz-schema/src/validation.ts`.
- **Validation Approach:** Add negative unit tests in `packages/quiz-schema/src/quiz.schema.test.ts` for dangling `correctAnswerId`, dangling `correctAnswerIds`, duplicate `option.id`, duplicate `pair.id`, and dangling `option.mediaId`.

---

#### F-03: Question reuse & duplication preserve nested option/pair IDs and orphan media references

- **Severity:** High
- **Evidence:**
  - `apps/studio/src/pages/QuestionLibraryPage.tsx`: `handleCopyToQuiz` (lines 59–74)
  - `apps/studio/src/app/editor-store.ts`: `duplicateQuestion` (lines 202–225)
  - `apps/studio/src/services/quiz-repository.ts`: `duplicateQuiz` (lines 136–140)
- **Description:**
  - `QuestionLibraryPage.handleCopyToQuiz` shallow-copies `source` with only a new `question.id`:
    - If copied into the **same** quiz, all `option.id` and `pair.id` values are duplicated across two questions.
    - If copied into a **different** quiz and `source.mediaId` is set, the target quiz's `mediaAssets` array is **not** updated and `db.mediaAssets` is **not** cloned. `checkQuizReadiness` will fail on export, or if the source quiz is deleted, the media vanishes.
  - `editor-store.duplicateQuestion` similarly shallow-copies `original` without regenerating `option.id`s or `pair.id`s (and remapping `correctAnswerId` / `correctAnswerIds`).
  - `quiz-repository.duplicateQuiz` remaps `question.mediaId` and `coverMediaId`, but does not regenerate `question.options[].id`, `pair.id`, or remap `option.mediaId`.
- **Impact:** Cross-quiz question reuse breaks media integrity; duplicating questions creates non-unique nested IDs.
- **Recommended Solution:**
  1. Extract a shared `cloneQuestionWithFreshIds(question, mediaIdMap?)` helper in `quiz-repository.ts` that regenerates `question.id`, `options[].id` (remapping `correctAnswerId`/`correctAnswerIds`), and `pairs[].id`.
  2. In `QuestionLibraryPage.handleCopyToQuiz`, if `source.mediaId` exists, clone the `MediaAssetRecord` in `db.mediaAssets` for `targetQuizId` with a new `mediaId` and append the `MediaAsset` metadata to `updatedQuiz.mediaAssets` inside a transaction.
- **Dependencies:** `apps/studio/src/services/quiz-repository.ts`, `apps/studio/src/app/editor-store.ts`, `apps/studio/src/pages/QuestionLibraryPage.tsx`.
- **Validation Approach:** Integration test verifying that copying a media-backed question across quizzes creates an independent `MediaAssetRecord` and distinct option/pair UUIDs.

---

#### F-04: Media binary existence is not verified on export, and `MediaLibraryPage` can break quiz references

- **Severity:** High
- **Evidence:**
  - `apps/studio/src/services/media-service.ts`: `collectQuizAssetMap` (lines 142–155)
  - `apps/studio/src/pages/MediaLibraryPage.tsx`: `handleDelete` (lines 37–41)
  - `apps/studio/src/app/editor-store.ts`: `detachMediaAsset` (lines 254–283)
- **Description:**
  - `collectQuizAssetMap` silently skips any `asset` where `db.mediaAssets.get(asset.id)` returns `undefined`, allowing `exportQuizPackage` to produce a `.quizx` archive missing its referenced media files.
  - `MediaLibraryPage.handleDelete` deletes a row from `db.mediaAssets` directly **without** removing its metadata from the owning quiz's `mediaAssets` array or clearing `coverMediaId` / `question.mediaId`.
  - Conversely, `editor-store.detachMediaAsset` removes unreferenced assets from `quiz.mediaAssets`, **but never deletes the binary blob from `db.mediaAssets`** (and cannot safely delete it immediately because undo/redo `past` states may still reference it).
- **Impact:** Deleting media from Media Library leaves broken references in quizzes; replacing/detaching media in the editor permanently leaks binary blobs (up to 200 MB/video) in IndexedDB.
- **Recommended Solution:**
  1. In `collectQuizAssetMap`, throw an explicit error if any declared `MediaAsset` is missing from `db.mediaAssets`.
  2. In `MediaLibraryPage.handleDelete`, either block deletion if the asset is still referenced by a quiz (showing which quiz uses it) or atomically clean up the quiz's references in a Dexie transaction.
  3. Add a background/on-save garbage collector for `db.mediaAssets`: when saving a quiz (with undo history cleared or after `unloadQuiz`), delete `db.mediaAssets` rows for `quizId` that are no longer in `quiz.mediaAssets`.
- **Dependencies:** `apps/studio/src/services/media-service.ts`, `apps/studio/src/pages/MediaLibraryPage.tsx`, `apps/studio/src/services/quiz-repository.ts`.
- **Validation Approach:** Unit test exporting a quiz with a missing `db.mediaAssets` row (expect error) and verifying orphaned blobs are pruned after `unloadQuiz` / explicit cleanup.

---

### Section B: Viewer SQLite & Session Persistence

#### F-05: `get_session_detail` returns zeroed participant metrics and empty `answers`, breaking Session History and CSV export

- **Severity:** Critical
- **Evidence:**
  - `apps/viewer/src-tauri/src/commands.rs`: `get_session_detail` (lines 158–244)
  - `packages/game-core/src/results.ts`: `SessionResults`, `ParticipantResult`, `resultsToCSV` (lines 5–90)
  - `apps/viewer/src/screens/SessionHistoryScreen.tsx`: lines 31–35, 93–100
- **Description:** `commands.rs` `get_session_detail` constructs `participantResults` with hardcoded placeholder values:
  - `"rank": 0`, `"correctAnswers": 0`, `"incorrectAnswers": 0`, `"accuracyPercent": 0`, `"answers": []` (lines 193–198)
  - `"totalQuestions": 0` (line 238)
  - It puts `question_results` into a top-level `"questionResults"` array instead of nesting each participant's answers into `participantResults[i].answers`.
  - Because `SessionHistoryScreen` renders `pr.accuracyPercent` and passes `session.results` directly to `resultsToCSV(session.results)`, **every reopened session in Tauri Viewer shows 0% accuracy and exports `Rank=0, Correct=0, Incorrect=0, Accuracy=0` in CSV**.
- **Impact:** Complete loss of meaningful session analytics and broken CSV gradebook exports in the desktop Viewer app.
- **Recommended Solution:**
  1. In `get_session_detail` (or in `viewer-bridge.ts` mapping), group `question_results` by `participant_id` into each `ParticipantResult.answers`, compute `correctAnswers`, `incorrectAnswers`, `accuracyPercent`, tie-aware `rank`, and `totalQuestions` (either stored as a column on `sessions` or derived from distinct `question_id` count).
  2. Better yet, store `total_questions` on the `sessions` table so unanswered questions in aborted/timed-out sessions are counted accurately.
- **Dependencies:** `apps/viewer/src-tauri/src/commands.rs`, `apps/viewer/src-tauri/src/db.rs`, `apps/viewer/src/services/viewer-bridge.ts`.
- **Validation Approach:** Rust unit test + Vitest/Tauri integration test: save a `SessionResults` with 2 participants and 3 questions, call `get_session_detail`, and assert `rank`, `correctAnswers`, `incorrectAnswers`, `accuracyPercent`, `answers`, and `resultsToCSV` match the original `SessionResults`.

---

#### F-06: `save_game_session` executes multi-table SQLite writes without a transaction

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src-tauri/src/commands.rs`: `save_game_session` (lines 65–97)
- **Description:** `save_game_session` runs three sequential `db.execute` calls/loops (`sessions`, `session_participants`, `question_results`) without `BEGIN IMMEDIATE` / `COMMIT`. Additionally:
  - `sessions` uses `INSERT OR REPLACE`, which in SQLite performs a `DELETE` + `INSERT`, triggering `ON DELETE CASCADE` on `session_participants` and `question_results` if the session ID already exists.
  - `question_results` uses `INSERT INTO question_results` with an `AUTOINCREMENT` ID, so retrying a partial save duplicates rows.
- **Impact:** A mid-write failure or retry leaves corrupt/partial session records or duplicated `question_results` rows.
- **Recommended Solution:**
  1. Wrap `save_game_session` in `let tx = db.unchecked_transaction()?; ... tx.commit()?;`.
  2. Delete existing `question_results` for `payload.id` (or use `ON CONFLICT(id) DO UPDATE`) inside the same transaction if idempotency on `session_id` is desired.
- **Dependencies:** `apps/viewer/src-tauri/src/commands.rs`.
- **Validation Approach:** Rust unit test simulating a constraint error on the 2nd participant and asserting the `sessions` row is rolled back.

---

#### F-07: SQLite schema & documentation drift and missing foreign key on `participant_id`

- **Severity:** Medium
- **Evidence:**
  - `apps/viewer/src-tauri/src/db.rs`: lines 24–44
  - `docs/DATA-MODEL.md`: lines 23–25
- **Description:**
  - `docs/DATA-MODEL.md` names the table `participants`, whereas `db.rs` creates `session_participants`.
  - `question_results` has `FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE`, but **no foreign key** referencing `session_participants(id)`.
  - `sessions` has no `total_questions` column and no `schema_version` tracking.
- **Impact:** Orphaned `question_results` rows can exist without a matching participant; documentation misleads contributors.
- **Recommended Solution:** Add `FOREIGN KEY (participant_id) REFERENCES session_participants(id) ON DELETE CASCADE` and `total_questions INTEGER NOT NULL DEFAULT 0` in a versioned migration; update `docs/DATA-MODEL.md` in a follow-up PR.
- **Dependencies:** `apps/viewer/src-tauri/src/db.rs`.
- **Validation Approach:** Rust test verifying `PRAGMA foreign_keys = ON` rejects a `question_results` insert with an unknown `participant_id`.

---

#### F-08: Unhandled DB initialization panics and N+1 IPC queries in Viewer

- **Severity:** Medium
- **Evidence:**
  - `apps/viewer/src-tauri/src/main.rs`: lines 22–25 (`expect("Failed to get app data dir")`, `expect("Failed to initialize database")`)
  - `apps/viewer/src/services/viewer-bridge.ts`: `listStoredSessions` (lines 258–275)
- **Description:**
  - If `app_data_dir` is unavailable, read-only, or `quizora.db` is locked/corrupt, `main.rs` panics and crashes the Viewer immediately at launch with no user-facing error.
  - `listStoredSessions` fetches up to 50 session summaries and then issues up to 50 sequential `invoke('get_session_detail', ...)` IPC calls.
- **Impact:** Poor resilience on locked-down school Windows PCs; noticeable UI lag as session history grows.
- **Recommended Solution:**
  1. Surface DB initialization errors gracefully (e.g., fallback to an in-memory SQLite DB with a non-blocking UI warning banner, or show a recovery dialog).
  2. Lazy-load `get_session_detail` only when a user expands a session card or exports CSV in `SessionHistoryScreen.tsx`, rather than eagerly loading all 50 details on mount.
- **Dependencies:** `apps/viewer/src-tauri/src/main.rs`, `apps/viewer/src/services/viewer-bridge.ts`, `apps/viewer/src/screens/SessionHistoryScreen.tsx`.
- **Validation Approach:** Profile `SessionHistoryScreen` mount with 50 sessions; verify only 1 IPC call (`list_session_history`) runs on initial load.

---

### Section C: Studio Autosave, Transactions & Repository Layer

#### F-09: Autosave race condition drops edits made during async `saveNow()`, and no `beforeunload` guard exists

- **Severity:** High
- **Evidence:**
  - `apps/studio/src/app/editor-store.ts`: `saveNow` (lines 323–334), `markSaved` (lines 336–337), autosave subscription (lines 347–360)
  - `apps/studio/src/components/editor/EditorLayout.tsx`: no `beforeunload` listener
- **Description:**
  1. The autosave subscription watches `state.isDirty`. If the user types while `isSaving` is `true`, `isDirty` is already `true`, so the subscription does not reschedule a save. When the in-flight `saveQuiz` resolves, `markSaved()` unconditionally sets `isDirty: false`, **silently marking newer unsaved edits as saved**.
  2. Calling `saveNow()` directly (e.g., `Ctrl+S` or `handleExport`) while an autosave is in progress returns early (`if (!quiz || isSaving) return;`), so `handleExport` can export stale data!
  3. There is no `beforeunload` handler to warn or flush pending saves when closing the browser tab.
- **Impact:** Silent data loss during rapid typing or immediate export/close after an edit.
- **Recommended Solution:**
  1. Track a monotonic `editRevision` counter (incremented on every mutation) and `savedRevision`. In `saveNow()`, capture `targetRevision = editRevision`; only clear `isDirty` if `get().editRevision === targetRevision`, otherwise immediately re-trigger `saveNow()`.
  2. If `saveNow()` is called while `isSaving` is `true`, await the active save promise and then save again if `editRevision > savedRevision`.
  3. Add a `beforeunload` listener in `EditorLayout.tsx` when `isDirty || isSaving` is true.
- **Dependencies:** `apps/studio/src/app/editor-store.ts`, `apps/studio/src/components/editor/EditorLayout.tsx`.
- **Validation Approach:** Unit test simulating a slow `saveQuiz` mock while mutating `updateQuizMeta` mid-flight, asserting a second save is triggered and the final persisted quiz reflects the latest edit.

---

#### F-10: `saveNow()` and `handleExport()` overwrite `ready` quiz status back to `draft`

- **Severity:** Medium
- **Evidence:**
  - `apps/studio/src/app/editor-store.ts`: `saveNow` calls `saveQuiz(quiz, true)` (line 328)
  - `apps/studio/src/components/editor/EditorLayout.tsx`: `handleExport` calls `await saveNow()` then `exportQuizPackage(quiz)` (lines 136–137)
  - `apps/studio/src/services/quiz-repository.ts`: `saveQuiz` sets `status: isDraft ? 'draft' : 'ready'` (line 75)
- **Description:** Every autosave or manual `Ctrl+S` forces `isDraft = true` and `status = 'draft'`. Even after a successful `.quizx` export, the quiz remains marked `Draft` in `MyQuizzesPage` and IndexedDB.
- **Impact:** Confusing status badges (`Draft` shown on exported/ready quizzes) and loss of `ready` state on any edit.
- **Recommended Solution:** Compute readiness automatically or preserve `isDraft: false` when `checkQuizReadiness(quiz).valid` is true on explicit publish/export, and update `QuizRecord.isDraft = false` after `exportQuizPackage` succeeds.
- **Dependencies:** `apps/studio/src/app/editor-store.ts`, `apps/studio/src/components/editor/EditorLayout.tsx`, `apps/studio/src/services/quiz-repository.ts`.
- **Validation Approach:** Test that exporting a valid quiz transitions its `QuizRecord.isDraft` to `false` and `quiz.status` to `'ready'`.

---

#### F-11: Repository layer lacks a formal storage interface and atomic multi-store writes

- **Severity:** Medium
- **Evidence:**
  - `apps/studio/src/services/quiz-repository.ts`: `duplicateQuiz` (lines 103–149), `saveImportedPackage` (lines 208–232)
  - `apps/viewer/src/services/viewer-bridge.ts`
- **Description:**
  - `quiz-repository.ts` exports standalone functions tightly coupled to the Dexie singleton `db`, rather than a `QuizRepository` interface with swappable adapters (e.g., Dexie vs. Tauri SQLite vs. future sync).
  - Only `deleteQuiz` uses `db.transaction(...)`; `duplicateQuiz` and `saveImportedPackage` perform `mediaAssets.put` outside a transaction before `saveQuiz`.
- **Impact:** Partial failures leave orphaned media blobs; harder to mock or add optional desktop/sync backends.
- **Recommended Solution:** Wrap `duplicateQuiz` and `saveImportedPackage` in `db.transaction('rw', db.quizzes, db.mediaAssets, ...)` and define a `QuizStorageAdapter` interface for future backend/sync extensibility.
- **Dependencies:** `apps/studio/src/services/quiz-repository.ts`.
- **Validation Approach:** Unit test forcing `db.quizzes.put` to fail during `duplicateQuiz` and verifying `db.mediaAssets` is rolled back.

---

### Section D: Migrations, Quotas, IndexedDB Failures, Media & Crash Recovery

#### F-12: No SQLite migration runner and no Quiz document schema migration pipeline

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src-tauri/src/db.rs`: lines 11–50 (`CREATE TABLE IF NOT EXISTS` only, no `PRAGMA user_version` or migrations table)
  - `docs/DATA-MODEL.md`: line 21 ("Schema managed with explicit versioned migrations")
  - `apps/studio/src/services/database.ts`: line 63 (`this.version(1).stores(...)` only)
  - `packages/quiz-schema/src/quiz.schema.ts`: `schemaVersion` (line 225)
- **Description:** Contrary to `docs/DATA-MODEL.md`, `db.rs` has no versioned migration mechanism. Any future column additions (e.g., `total_questions`, `sync_state`) will not be applied to existing `quizora.db` files. Similarly, `QuizSchema.schemaVersion` (`'1.0.0'`) is never inspected or migrated when loading quizzes in `getQuiz` or `saveImportedPackage`.
- **Impact:** Future app updates will fail with SQLite column-not-found errors or Zod schema validation errors on older user data.
- **Recommended Solution:**
  1. In `db.rs`, read `PRAGMA user_version` and run ordered `MIGRATIONS: &[(u32, &str)]` inside transactions, incrementing `PRAGMA user_version` after each step.
  2. In `packages/quiz-schema`, add a `migrateQuizDocument(raw: unknown): Quiz` pipeline keyed by `schemaVersion` and invoke it in `getQuiz` and `readQuizxPackage`.
- **Dependencies:** `apps/viewer/src-tauri/src/db.rs`, `packages/quiz-schema`, `apps/studio/src/services/quiz-repository.ts`.
- **Validation Approach:** Unit test initializing SQLite with v1 schema, running v2 migration, and verifying existing rows + new columns survive.

---

#### F-13: No browser storage quota management, persistent storage request, or `QuotaExceededError` handling

- **Severity:** High
- **Evidence:**
  - `apps/studio/src/services/media-service.ts`: `storeMediaFile` (lines 70–102)
  - `apps/studio/src/services/quiz-repository.ts`: `saveQuiz` (lines 52–84)
  - `apps/viewer/src/services/viewer-bridge.ts`: `saveSessionResults` browser fallback (lines 237–256)
  - `packages/quiz-schema/src/validation.ts`: `MAX_VIDEO_SIZE_BYTES = 200 * 1024 * 1024` (line 130)
- **Description:**
  - Studio allows uploading up to 200 MB per video into IndexedDB (`ArrayBuffer`), yet never calls `navigator.storage.persist()` (to prevent browser eviction under disk pressure) or `navigator.storage.estimate()` (to warn educators before running out of space).
  - Neither `storeMediaFile`, `saveQuiz`, nor `viewer-bridge.ts` (`localStorage.setItem`) catches `QuotaExceededError` to present an actionable recovery message (e.g., "Storage full — delete unused media or export quizzes").
- **Impact:** On school PCs with limited disk space or browser quotas, `localStorage` (5–10 MB cap) or IndexedDB silently fails or throws raw DOMExceptions, risking eviction of all educator quizzes by the browser.
- **Recommended Solution:**
  1. Call `navigator.storage?.persist?.()` on Studio startup and display storage usage (`navigator.storage.estimate()`) in `SettingsPage.tsx`.
  2. Catch `DOMException` (`name === 'QuotaExceededError'`) in `media-service.ts` and `quiz-repository.ts` and surface a localized, actionable error.
  3. In Viewer browser fallback, cap/prune `localStorage` sessions or migrate browser session storage to IndexedDB.
- **Dependencies:** `apps/studio/src/services/media-service.ts`, `apps/studio/src/pages/SettingsPage.tsx`, `apps/viewer/src/services/viewer-bridge.ts`.
- **Validation Approach:** Mock `db.mediaAssets.put` throwing `DOMException('QuotaExceededError')` and verify user-friendly error handling.

---

#### F-14: `MediaLibraryPage` loads all binary media into memory and leaks Blob URLs

- **Severity:** Medium
- **Evidence:**
  - `apps/studio/src/pages/MediaLibraryPage.tsx`: lines 13–35 (`getAllMediaRecords()`, `useEffect` cleanup with `[]` deps)
  - `apps/studio/src/services/media-service.ts`: `getAllMediaRecords` (lines 127–129)
- **Description:** `MediaLibraryPage` calls `db.mediaAssets.toArray()`, loading every `ArrayBuffer` (including all audio and 200 MB videos) into JS heap at once. Furthermore, the `useEffect(..., [])` cleanup function closes over the initial empty `urls` object (`{}`), so none of the `URL.createObjectURL` handles created inside `load()` are ever revoked on unmount.
- **Impact:** High memory pressure / OOM crashes in browser tabs when multiple videos/images are stored.
- **Recommended Solution:**
  1. Store `urls` in a `useRef<Record<string, string>>` and revoke all URLs in the unmount cleanup.
  2. Add a metadata-only query (or cursor/pagination) in `media-service.ts` so audio/video `ArrayBuffer`s are not loaded into memory unless previewed.
- **Dependencies:** `apps/studio/src/pages/MediaLibraryPage.tsx`, `apps/studio/src/services/media-service.ts`.
- **Validation Approach:** Unit test verifying `URL.revokeObjectURL` is called for every created URL on unmount.

---

#### F-15: No workspace backup/restore and no mid-session crash recovery

- **Severity:** Medium
- **Evidence:**
  - `apps/studio/src/pages/SettingsPage.tsx` (no backup/restore UI)
  - `apps/viewer/src/game-engine/game-store.ts`: `finishGame` (lines 305–327)
- **Description:**
  - Studio provides no way to export/import a full workspace backup (all quizzes + media + preferences). Clearing browser cache/profile permanently destroys all educator work.
  - Viewer's `game-store.ts` only persists session data when `finishGame()` completes. If the app crashes or a classroom PC loses power mid-quiz, all answers and scores are lost. Also, `finishGame()` does not wrap `saveSessionResults()` in `try/catch`—a SQLite error causes an unhandled promise rejection.
- **Impact:** Irrecoverable data loss on browser reset or mid-game crash.
- **Recommended Solution:**
  1. Add "Export All Quizzes Backup (.zip)" and "Restore Backup" actions in Studio `SettingsPage.tsx`.
  2. Persist active Viewer game state/answers incrementally (e.g., to `sessions` with `status = 'in_progress'` or `sessionStorage`), and wrap `saveSessionResults` in `try/catch` with a retry button on `ResultsScreen`.
- **Dependencies:** `apps/studio/src/pages/SettingsPage.tsx`, `apps/viewer/src/game-engine/game-store.ts`.
- **Validation Approach:** Test backup/restore round-trip with 2 quizzes + media; test `saveSessionResults` failure handling in `game-store.ts`.

---

#### F-16: No IndexedDB open-failure or multi-tab `versionchange` handling

- **Severity:** Low
- **Evidence:**
  - `apps/studio/src/services/database.ts`: `QuizoraDatabase` (lines 53–73)
- **Description:** `QuizoraDatabase` does not attach `db.on('versionchange', ...)` or catch `Dexie.OpenFailedError` (e.g., Firefox/Safari private browsing or corrupted IndexedDB).
- **Impact:** Unhandled promise rejections on startup in restricted browser environments or when multiple tabs are open during a future schema upgrade.
- **Recommended Solution:** Register `this.on('versionchange', () => { this.close(); })` and wrap initial DB access in an error boundary / fallback banner explaining that local storage is blocked.
- **Dependencies:** `apps/studio/src/services/database.ts`, `apps/studio/src/app/App.tsx`.
- **Validation Approach:** Simulate `OpenFailedError` in Vitest and verify graceful UI fallback.

---

## 3. Optional Future Sync Architecture (Strictly Offline-First)

To support future multi-device or school-server sync **without ever making cloud accounts or internet access mandatory**, Quizora should adopt a **Local-First, Opt-In Sync Adapter** architecture:

### Core Principles

1. **Local DB is Always Primary:** Studio (IndexedDB) and Viewer (SQLite) read and write exclusively to local storage. Sync is an asynchronous background process, never on the critical path of editing, exporting `.quizx`, or playing a quiz.
2. **Zero Network by Default:** When no sync provider is configured (default state), the active `SyncAdapter` is `NoOpSyncAdapter`—making zero network requests.
3. **Portable Identity:** No mandatory login. Sync providers can authenticate independently (e.g., WebDAV/school NAS token, LAN peer pairing code, or optional Quizora Cloud account).

### Required Data Model Extensions (Non-Breaking)

- **Quiz & Session Records:**
  - `revision: number` (monotonic local increment on each save)
  - `syncVersion?: number` (last acknowledged server/remote revision)
  - `updatedAt: string` (ISO-8601 UTC)
  - `deletedAt?: string` (soft-delete tombstone so deletions propagate instead of resurrecting)
  - `dirtyForSync?: boolean` (indexed flag for pending push)
- **Media Assets:**
  - `sha256: string` (content-addressed hash computed on ingest) — enables deduplication across quizzes and avoids re-uploading unchanged images/videos.

### Sync Interface & Conflict Resolution

```ts
export interface SyncAdapter {
  readonly id: string; // 'noop' | 'folder' | 'lan' | 'cloud'
  pullChanges(sinceCursor: string | null): Promise<SyncPullResult>;
  pushChanges(mutations: SyncMutation[]): Promise<SyncPushResult>;
  uploadMediaBlob(sha256: string, data: ArrayBuffer, mimeType: string): Promise<void>;
  downloadMediaBlob(sha256: string): Promise<ArrayBuffer>;
}
```

- **Conflict Resolution:** Never silently overwrite educator work. Use **Last-Write-Wins for metadata** when non-conflicting, and **Conflict Copy Preservation** (`"<Title> (Conflict Copy - <Device>)"`) when two devices edit the same quiz concurrently (`baseSyncVersion !== remoteSyncVersion`).
- **Transport Options:** Because the interface is transport-agnostic, the same sync engine can power **Cloud Sync**, **Classroom LAN Sync** (Studio -> Viewer), or **Shared Network Folder / USB Sync** for offline schools.

---

## 4. Prioritized Remediation Roadmap

| Priority          | ID                                     | Summary                                                                                                                                               | Target Files                                                                               |
| :---------------- | :------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| **P0 (Critical)** | **F-01**                               | Regenerate `mediaAsset.id`s on colliding `.quizx` import + wrap in transaction                                                                        | `quiz-repository.ts`, `media-service.ts`                                                   |
| **P0 (Critical)** | **F-05**                               | Populate `rank`, `correctAnswers`, `incorrectAnswers`, `accuracyPercent`, `answers`, `totalQuestions` in `get_session_detail`                         | `commands.rs`, `db.rs`, `viewer-bridge.ts`                                                 |
| **P1 (High)**     | **F-02**                               | Validate `correctAnswerId(s)`, `option.mediaId`, and ID uniqueness in schema/readiness                                                                | `quiz.schema.ts`, `validation.ts`                                                          |
| **P1 (High)**     | **F-03**                               | Clone nested option/pair IDs and media assets on question copy/duplication                                                                            | `QuestionLibraryPage.tsx`, `editor-store.ts`, `quiz-repository.ts`                         |
| **P1 (High)**     | **F-04**                               | Fail export on missing media blobs; sync `MediaLibraryPage` deletes & GC orphaned blobs                                                               | `media-service.ts`, `MediaLibraryPage.tsx`                                                 |
| **P1 (High)**     | **F-06**                               | Wrap `save_game_session` in a SQLite transaction                                                                                                      | `commands.rs`                                                                              |
| **P1 (High)**     | **F-09**                               | Fix autosave `isDirty` race condition with `editRevision` + add `beforeunload` guard                                                                  | `editor-store.ts`, `EditorLayout.tsx`                                                      |
| **P1 (High)**     | **F-12**                               | Implement `PRAGMA user_version` SQLite migrations & `Quiz` `schemaVersion` migrator                                                                   | `db.rs`, `quiz-schema`                                                                     |
| **P1 (High)**     | **F-13**                               | Request `navigator.storage.persist()`, show quota usage, handle `QuotaExceededError`                                                                  | `media-service.ts`, `SettingsPage.tsx`, `viewer-bridge.ts`                                 |
| **P2 (Medium)**   | **F-07, F-08, F-10, F-11, F-14, F-15** | Lazy-load session details, graceful DB init error, preserve `ready` status, fix Blob URL leak, add workspace backup/restore & mid-game crash recovery | `main.rs`, `viewer-bridge.ts`, `MediaLibraryPage.tsx`, `SettingsPage.tsx`, `game-store.ts` |
| **P3 (Low)**      | **F-16**                               | Add IndexedDB `versionchange` and `OpenFailedError` handling                                                                                          | `database.ts`, `App.tsx`                                                                   |

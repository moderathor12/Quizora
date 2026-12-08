# Quizora Quality Assurance (QA) Audit

**Auditor:** AGENT 09 — Quality Assurance (`qa-2`)  
**Scope:** Unit tests, integration tests, Playwright E2E tests, Rust tests, CI test gates, reliability, performance, regression coverage, cross-application interoperability, malformed/hostile `.quizx` coverage, and acceptance criteria.  
**Constraint Check:** Read-only audit; no existing source files, configs, or docs were modified.

---

## 1. Executive Summary & Observed Test Execution

Quizora has a clean monorepo test layout with Vitest configured across 6 of 7 TypeScript/React workspace packages and Playwright configured for Studio-to-Viewer E2E testing, plus 4 Rust unit tests in `apps/viewer/src-tauri`. However, **overall test depth is shallow**: only **28 Vitest unit/integration tests**, **1 Playwright E2E test**, and **4 Rust unit tests** exist across the entire repository. Critical user flows, hostile `.quizx` edge cases, Tauri IPC bridges, Rust/TypeScript format parity, and performance/load bounds remain largely untested.

### Observed Test Execution Results (2026-12-08)

| Suite / Command         | Scope                                         | Result           | Exact Observed Output                                                                                                                                                                                                                    |
| :---------------------- | :-------------------------------------------- | :--------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`             | Root script (`pnpm -r test`)                  | **FAILED** (env) | `'pnpm' is not recognized as an internal or external command` (requires `corepack pnpm` when `pnpm` is not globally on `PATH`)                                                                                                           |
| `corepack pnpm -r test` | `@quizora/quiz-schema`                        | **PASSED**       | `1 test file, 11 passed (11)` — Duration `1.19s` (`tests 19ms`)                                                                                                                                                                          |
| `corepack pnpm -r test` | `@quizora/shared-types`                       | **PASSED**       | `1 test file, 2 passed (2)` — Duration `1.79s` (`tests 9ms`)                                                                                                                                                                             |
| `corepack pnpm -r test` | `@quizora/game-core`                          | **PASSED**       | `1 test file, 5 passed (5)` — Duration `2.25s` (`tests 12ms`)                                                                                                                                                                            |
| `corepack pnpm -r test` | `@quizora/quizx-core`                         | **PASSED**       | `1 test file, 5 passed (5)` — Duration `2.61s` (`tests 76ms`)                                                                                                                                                                            |
| `corepack pnpm -r test` | `@quizora/viewer`                             | **PASSED**       | `1 test file, 2 passed (2)` — Duration `10.69s` (`tests 231ms`)                                                                                                                                                                          |
| `corepack pnpm -r test` | `@quizora/studio`                             | **PASSED**       | `1 test file, 3 passed (3)` — Duration `11.04s` (`tests 335ms`); emitted React Router v7 future-flag warnings on `stderr`                                                                                                                |
| `corepack pnpm -r test` | `@quizora/ui`                                 | **SKIPPED**      | No `test` script in `packages/ui/package.json` (`Scope: 7 of 8 workspace projects`)                                                                                                                                                      |
| `npx playwright test`   | `tests/e2e/studio-to-viewer.spec.ts`          | **PASSED**       | `1 passed (19.6s)` (test runtime `8.6s`) against prebuilt `apps/studio/dist` (`:4173`) and `apps/viewer/dist` (`:4174`)                                                                                                                  |
| `cargo test`            | `apps/viewer/src-tauri` (`db.rs`, `quizx.rs`) | **NOT RUN**      | `cargo` is not installed in this environment (`cargo : The term 'cargo' is not recognized`); 4 tests (`test_initialize_db_in_memory`, `test_is_safe_path`, `test_sha256_hex`, `test_rejects_missing_file`) could not be executed locally |

---

## 2. Detailed QA Findings

### QA-01 — CI Swallows Rust Test Failures, Skips Lint, and Omits Playwright E2E

- **Severity:** Critical
- **Evidence:**
  - `.github/workflows/ci.yml` (`verify-ts` job lines 10–28, `verify-rust` job lines 29–37)
  - Root `package.json` (`"lint": "pnpm -r lint"`, `"test:e2e": "playwright test"`)
- **Description:**
  1. `verify-rust` runs `cargo test --no-default-features || cargo check`. Because `|| cargo check` is a fallback, **failing Rust unit tests will still pass CI** as long as `cargo check` compiles.
  2. `verify-ts` is named `Typecheck, Lint, Test & Build`, yet it **never runs `pnpm lint`** or `pnpm format:check`.
  3. `verify-ts` builds both apps (`build:studio`, `build:viewer`) but **never runs `pnpm test:e2e`**. Cross-app E2E regressions can merge to `main` undetected.
- **Impact:** Broken Rust tests, lint violations, and Studio-to-Viewer E2E regressions are not blocked by CI.
- **Recommended Solution:**
  - Replace `cargo test --no-default-features || cargo check` with `cargo test --no-default-features` (no `||` fallback).
  - Add `pnpm lint` to `verify-ts`.
  - Add a `verify-e2e` job in `ci.yml` (after `build:studio` and `build:viewer`, or building both) that installs Playwright Chromium and runs `corepack pnpm test:e2e`.
- **Dependencies:** DevOps / GitHub Actions runner setup (`npx playwright install --with-deps chromium`).
- **Validation Approach:** Introduce a temporary failing Rust test or lint error in a PR branch and verify CI fails; verify `verify-e2e` uploads Playwright HTML/trace artifacts on failure.

---

### QA-02 — Insufficient Malformed & Hostile `.quizx` Security/Fuzz Test Coverage

- **Severity:** High
- **Evidence:**
  - `packages/quizx-core/src/package-io.test.ts` (lines 84–156: only 5 tests)
  - `packages/quizx-core/src/package-io.ts` (`readQuizxPackage`, `QUIZX_LIMITS`, lines 53–325)
  - `packages/quizx-core/src/manifest.ts` (`isSafePath`, `ManifestSchema`, lines 29–160)
  - `apps/viewer/src-tauri/src/quizx.rs` (`open_quizx_package`, `tests` module lines 169–197)
- **Description:**
  `package-io.test.ts` only tests 4 negative cases: non-ZIP buffer (`INVALID_ZIP`), `../../evil.txt` (`UNSAFE_PATH`), major version `2.0` (`VERSION_INCOMPATIBLE`), and `quiz.json` title tampering (`CHECKSUM_MISMATCH`). The following hostile/malformed scenarios have **zero automated tests** in either TypeScript or Rust:
  1. **Resource exhaustion / ZIP bombs:** `SIZE_EXCEEDED` (`> 500 MB`), `UNCOMPRESSED_SIZE_EXCEEDED` (`> 1 GB`), `TOO_MANY_ENTRIES` (`> 1000` entries), `MAX_JSON_SIZE_BYTES` (`> 10 MB` for `manifest.json` or `quiz.json`), and `MAX_PATH_LENGTH` (`> 260`).
  2. **Null-byte & traversal variants:** `file\0.json` is tested in Rust (`quizx.rs:181`) but **not** in TypeScript `isSafePath()` (`manifest.ts:123–145` does not check for `\0`), nor are `assets/images/../../evil.png`, backslash traversal `..\secret.txt`, or URL-encoded `%2e%2e%2f` tested.
  3. **Missing or malformed core entries:** `MISSING_MANIFEST`, `MANIFEST_READ_ERROR`, `MANIFEST_PARSE_ERROR`, `MANIFEST_INVALID`, `MISSING_QUIZ`, `QUIZ_PARSE_ERROR`, `QUIZ_SCHEMA_ERROR`.
  4. **Asset & integrity anomalies:** `INVALID_MEDIA_ASSET` (disallowed MIME type or oversized asset metadata), `MISSING_ASSET` warning (referenced in `quiz.mediaAssets` but absent from `assets/`), and **omitted `checksum` field** (note `ManifestSchema.checksum` is `.optional()`, allowing an attacker to strip `checksum` from `manifest.json` and bypass `CHECKSUM_MISMATCH` without test coverage documenting/verifying this behavior).
  5. **Prototype pollution / hostile JSON:** `__proto__` or `constructor` keys in `manifest.json` or `quiz.json`.
- **Impact:** Regressions in ZIP bomb defenses, path sanitization, or schema validation in either `quizx-core` or `quizx.rs` can ship unnoticed, exposing Desktop Viewer and Studio to crashes, DoS, or arbitrary file read/write risks.
- **Recommended Solution:**
  - Expand `packages/quizx-core/src/package-io.test.ts` with a comprehensive malformed/hostile fixture matrix covering every error/warning code in `readQuizxPackage` (`MISSING_MANIFEST`, `MANIFEST_PARSE_ERROR`, `QUIZ_SCHEMA_ERROR`, `TOO_MANY_ENTRIES`, `UNCOMPRESSED_SIZE_EXCEEDED`, `INVALID_MEDIA_ASSET`, `MISSING_ASSET`, null-byte paths, backslash traversal, stripped checksum).
  - Add corresponding unit tests in `apps/viewer/src-tauri/src/quizx.rs` using `tempfile` / in-memory ZIP buffers to test `open_quizx_package` against corrupt ZIPs, missing `manifest.json`/`quiz.json`, checksum mismatch, and oversized entries.
- **Dependencies:** `@quizora/quizx-core`, `apps/viewer/src-tauri` (`zip`, `tempfile` dev-dependency).
- **Validation Approach:** Run `corepack pnpm --filter @quizora/quizx-core test` and `cargo test` in `apps/viewer/src-tauri` and verify all negative cases return expected structured error codes without throwing unhandled exceptions.

---

### QA-03 — No Cross-Application Interoperability Tests Between Rust (`quizx.rs`) and TypeScript (`quizx-core`), or Tauri IPC (`viewer-bridge.ts`)

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src/services/viewer-bridge.ts` (`openQuizxByPath`, `saveSessionResults`, `getSessionHistory`, lines 100–308)
  - `apps/viewer/src-tauri/src/quizx.rs` (`open_quizx_package`)
  - `apps/viewer/src-tauri/src/commands.rs`
  - `apps/viewer/src/viewer.test.tsx` (only tests `useGameStore` with `quizx-core` in jsdom; never exercises `viewer-bridge.ts` or Tauri IPC)
- **Description:**
  Studio exports `.quizx` using TypeScript (`@quizora/quizx-core`), while the Windows Desktop Viewer opens `.quizx` via Rust (`apps/viewer/src-tauri/src/quizx.rs`) when `__TAURI_INTERNALS__` is present, falling back to `readQuizxPackage` in browser mode. Currently:
  1. There is **no golden-file interoperability test** where a `.quizx` generated by `writeQuizxPackage` (with all 6 question types, media assets, Azerbaijani UTF-8 text, and SHA-256 checksum) is opened and validated by Rust `open_quizx_package`.
  2. `viewer-bridge.ts` (including `base64ToUint8Array`, `openQuizxByPath` Tauri branch vs browser fallback, `saveSessionResults`, `getRecentQuizzes`, `localStorage` fallback) has **0% unit test coverage**.
- **Impact:** Format drift between TS `writeQuizxPackage` and Rust `open_quizx_package` (e.g., manifest field casing, `assets/` path prefixing, checksum calculation, UTF-8 encoding) or IPC deserialization bugs will only be caught manually in a built Windows `.exe`.
- **Recommended Solution:**
  - Generate a canonical golden `.quizx` fixture (e.g., via a test/script in `packages/quizx-core` or `tests/fixtures/`) and assert in Rust `quizx.rs` tests that `open_quizx_package` parses it with zero errors and matching checksum/assets.
  - Add unit tests for `apps/viewer/src/services/viewer-bridge.ts` mocking `window.__TAURI_INTERNALS__` and `@tauri-apps/api/core` `invoke` to verify both Tauri and browser fallback paths.
- **Dependencies:** Rust toolchain in CI (`windows-latest` already has it), `@tauri-apps/api` mock helpers in `apps/viewer`.
- **Validation Approach:** Run `cargo test` against the golden `.quizx` fixture and `corepack pnpm --filter @quizora/viewer test` for `viewer-bridge.ts`.

---

### QA-04 — Minimal UI & Component Regression Coverage Across Studio, Viewer, and `@quizora/ui`

- **Severity:** High
- **Evidence:**
  - `packages/ui/package.json` (no `test` script; 0 tests for `ConfirmDialog.tsx`, `QuizoraLogo.tsx`)
  - `apps/studio/src/studio.test.tsx` (lines 78–86: only renders `DashboardPage` empty state; 0 UI tests for `QuizEditorPage`, `QuestionEditor`, `QuestionSettings`, `QuizSettingsPanel`, `MediaUploader`, `QuizPreviewModal`, `ImportPreviewModal`, `MyQuizzesPage`, `MediaLibraryPage`, `QuestionLibraryPage`, `SettingsPage`, `preferences-service.ts`, `media-service.ts`)
  - `apps/viewer/src/viewer.test.tsx` (lines 137–141: only renders `HomeScreen`; 0 UI tests for `QuizPreviewPanel`, `ModeSelectionScreen`, `GameplayScreen`, `ResultsScreen`, `LeaderboardScreen`, `SessionHistoryScreen`, `drag-drop.ts`)
- **Description:**
  Almost the entire React UI layer across both apps and the shared UI library has no component-level or interaction tests. Business-critical UI logic—such as `ImportPreviewModal` validation error display, `QuestionEditor` type switching, `MediaUploader` MIME/size rejection, `GameplayScreen` keyboard shortcuts/timer countdown/media rendering, and `ResultsScreen` CSV export—is completely uncovered by Vitest/Testing Library.
- **Impact:** UI regressions, broken form bindings, i18n (`en`/`az`) missing-label bugs, and accessibility regressions can occur without any test failure.
- **Recommended Solution:**
  - Add `vitest` + `@testing-library/react` tests to `packages/ui` (`ConfirmDialog` confirm/cancel callbacks, keyboard/ARIA behavior).
  - Add component/integration tests in `apps/studio` for `QuizEditorPage` / `QuestionEditor` (editing all 6 question types), `ImportPreviewModal` (valid vs invalid `.quizx`), `MediaUploader` (unsupported MIME/oversize file), and `media-service.ts` / `preferences-service.ts`.
  - Add component tests in `apps/viewer` for `ModeSelectionScreen` (participant/team setup), `GameplayScreen` (timer, pause, answer reveal, explanation), `ResultsScreen`, and `SessionHistoryScreen`.
- **Dependencies:** `@testing-library/user-event`, `@testing-library/react` (already installed in `apps/studio`; add `user-event` to `apps/viewer` if needed).
- **Validation Approach:** `corepack pnpm -r test` executes component suites across all 8 workspace packages (including `packages/ui`).

---

### QA-05 — Playwright E2E Suite Covers Only One Happy-Path Scenario

- **Severity:** High
- **Evidence:**
  - `tests/e2e/studio-to-viewer.spec.ts` (lines 8–97: 1 test covering `multiple_choice` + 1x1 PNG in `individual` mode)
  - `playwright.config.ts` (lines 1–30)
- **Description:**
  The E2E suite consists of a single test (`creates a quiz in Studio, exports .quizx, opens and plays it in Viewer`). It does **not** test:
  - The other 5 question types (`true_false`, `multiple_select`, `image_question`, `fill_in_the_blank`, `matching_pairs`) end-to-end in the browser.
  - `team` and `self_paced` game modes.
  - Studio re-importing an exported `.quizx` file (`ImportPreviewModal` -> `MyQuizzesPage`).
  - Negative E2E flows: uploading a corrupt/non-ZIP `.quizx` in Viewer or Studio, or attempting to export an incomplete/empty quiz in Studio.
  - Theme switching and `en`/`az` locale switching across Studio and Viewer.
- **Impact:** End-to-end regressions in non-MC question types, team/self-paced gameplay, or `.quizx` import error handling will not be caught before release.
- **Recommended Solution:**
  - Expand `tests/e2e/` with modular specs:
    1. `studio-question-types.spec.ts` (create/export/play all 6 question types).
    2. `viewer-game-modes.spec.ts` (`team` multi-participant and `self_paced` navigation).
    3. `studio-import-and-errors.spec.ts` (re-import `.quizx` in Studio; reject corrupt `.quizx` with visible error UI in both Studio and Viewer).
- **Dependencies:** Prebuilt `apps/studio/dist` and `apps/viewer/dist` (or dev servers).
- **Validation Approach:** Run `corepack pnpm test:e2e` cleanly from a fresh build and verify all specs pass deterministically.

---

### QA-06 — Flaky & Non-Deterministic Patterns in Test Setup and Config

- **Severity:** Medium
- **Evidence:**
  - `apps/viewer/src/viewer.test.tsx` (line 210: `await new Promise((r) => setTimeout(r, 20));`)
  - `playwright.config.ts` (line 20: `reuseExistingServer: !process.env.CI`)
  - `package.json` (line 16: `"test": "pnpm -r test"`, line 17: `"test:e2e": "playwright test"`)
  - `apps/studio/src/studio.test.tsx` (stderr React Router v7 future flag warnings)
- **Description:**
  1. `viewer.test.tsx` uses a fixed `20ms` sleep (`setTimeout(r, 20)`) to wait for `finishGame()` async persistence before asserting `phase === 'results'`. Under CI CPU contention, `20ms` can race and cause intermittent failures.
  2. `playwright.config.ts` sets `reuseExistingServer: !process.env.CI`. Locally, if stale servers are already listening on ports `4173`/`4174`, Playwright silently tests against outdated builds.
  3. Running `pnpm test` fails on Windows environments where `corepack` is used without a global `pnpm` shim on `PATH`.
- **Impact:** Intermittent CI flakes (`setTimeout(r, 20)`), false-positive local E2E runs against stale `dist/` servers, and developer friction on Windows.
- **Recommended Solution:**
  - Replace `setTimeout(r, 20)` in `viewer.test.tsx` with `vi.waitFor(() => expect(useGameStore.getState().phase).toBe('results'))` or `await useGameStore.getState().finishGame()`.
  - Document `corepack pnpm -r test` / `build` prerequisite before `test:e2e`, or add a `pretest:e2e` check/script.
  - Opt into React Router v6 future flags in `MemoryRouter` tests (or test config) to keep test stderr clean.
- **Dependencies:** None.
- **Validation Approach:** Run `viewer.test.tsx` under `--repeat=20` or CPU throttling to confirm zero flakiness.

---

### QA-07 — Missing Edge-Case Unit Tests in `@quizora/game-core` and `@quizora/quiz-schema`

- **Severity:** Medium
- **Evidence:**
  - `packages/game-core/src/game-core.test.ts` (lines 52–205)
  - `packages/quiz-schema/src/quiz.schema.test.ts` (lines 56–152)
  - `packages/quiz-schema/src/validation.ts` (`checkQuizReadiness`, `validateMediaAsset`, lines 80–160)
- **Description:**
  1. `game-core.test.ts` does not test: `image_question` in `validateAnswer`, `multiple_select` with `allowPartialCredit: false` or wrong selections penalizing/zeroing score, `fill_in_the_blank` with `caseSensitive: true` and `normalizeWhitespace: false`, `matching_pairs` with empty/missing `pairMap`, `calculatePoints` with `timeLimitMs <= 0` or `responseTimeMs > timeLimitMs`, and `calculateResults` tie-breaking/rank numbering when two participants have identical scores.
  2. `quiz.schema.test.ts` does not test `checkQuizReadiness` when `question.mediaId` or `quiz.coverMediaId` references a non-existent `mediaAssets` entry, nor does it test `validateMediaAsset` for unsupported MIME types or oversized `sizeBytes`.
- **Impact:** Subtle scoring, tie-ranking, or readiness-check bugs can regress without detection.
- **Recommended Solution:**
  - Add parameterized unit tests in `game-core.test.ts` covering all option flags (`allowPartialCredit: false`, `caseSensitive: true`, `normalizeWhitespace: false`), boundary times (`0ms`, `> timeLimitMs`), `image_question`, and multi-participant ties in `calculateResults`.
  - Add tests in `quiz.schema.test.ts` for `checkQuizReadiness` dangling `mediaId`/`coverMediaId` and `validateMediaAsset` MIME/size boundaries.
- **Dependencies:** None.
- **Validation Approach:** `corepack pnpm --filter @quizora/game-core test` and `corepack pnpm --filter @quizora/quiz-schema test`.

---

### QA-08 — Zero Performance, Load, or Memory-Budget Test Coverage

- **Severity:** Medium
- **Evidence:**
  - `packages/quizx-core/src/package-io.ts` (lines 282–319: reads all assets into `Map<string, Uint8Array>` in memory)
  - `apps/viewer/src-tauri/src/quizx.rs` (`assets_base64` IPC payload)
  - Absence of any benchmark or load test files across `packages/`, `apps/`, and `tests/`.
- **Description:**
  `QUIZX_LIMITS` permits packages up to `500 MB` compressed / `1 GB` uncompressed and `1000` entries, yet there are no tests measuring:
  - Export/import latency and peak memory for a large quiz (e.g., 100 questions + 20–50 MB of media assets) in `quizx-core` and Studio IndexedDB (`dexie`).
  - Viewer gameplay responsiveness and object-URL cleanup when navigating across 50+ media-heavy questions.
  - E2E load/render timing budgets.
- **Impact:** Large real-world quizzes (especially with audio/video assets) could OOM or freeze the UI in Browser Studio or Tauri WebView2 without any prior warning.
- **Recommended Solution:**
  - Add a dedicated non-blocking performance benchmark suite (e.g., `vitest bench` or a `perf` script) testing `writeQuizxPackage` / `readQuizxPackage` on a 100-question, 25 MB synthetic `.quizx` package with timing thresholds (e.g., `< 2000ms` in Node).
  - Add a Playwright test verifying large quiz playback and checking that `URL.revokeObjectURL` / DOM node counts do not leak across question transitions.
- **Dependencies:** None.
- **Validation Approach:** Run benchmark script on CI or nightly schedule and track duration/heap delta.

---

### QA-09 — No Coverage Reporting or Threshold Enforcement

- **Severity:** Low
- **Evidence:**
  - `apps/studio/vite.config.ts`, `apps/viewer/vite.config.ts`, and `packages/*/package.json` (no `coverage` configuration or `@vitest/coverage-v8` dependency)
- **Description:**
  Vitest is configured without a coverage provider or minimum coverage thresholds, making it impossible to measure line/branch coverage or prevent coverage regressions in PRs.
- **Impact:** Blind spots in critical packages (`quizx-core`, `game-core`, `quiz-schema`) are not surfaced automatically.
- **Recommended Solution:**
  - Add `@vitest/coverage-v8` and configure `test.coverage` thresholds (e.g., `>= 85%` statements/branches for `packages/quiz-schema`, `packages/quizx-core`, `packages/game-core`).
- **Dependencies:** `@vitest/coverage-v8` devDependency.
- **Validation Approach:** Run `corepack pnpm -r -- test --coverage` and verify threshold enforcement.

---

## 3. Recommended Acceptance Criteria

### A. Pull Request (PR) Gate (Mandatory on every PR)

1. **Typecheck & Lint:** `corepack pnpm typecheck` and `corepack pnpm lint` pass with 0 errors and 0 warnings (`--max-warnings 0`).
2. **Unit & Integration Tests:** `corepack pnpm -r test` passes 100% across all workspace packages (including `@quizora/ui`).
3. **Rust Core Tests:** `cargo test --no-default-features` in `apps/viewer/src-tauri` passes 100% with **no** `|| cargo check` fallback.
4. **Build:** `corepack pnpm build:packages`, `corepack pnpm build:studio`, and `corepack pnpm build:viewer` succeed cleanly.
5. **E2E Smoke:** `corepack pnpm test:e2e` passes in headless Chromium against fresh `dist/` builds.

### B. Release / Pre-Merge Acceptance Criteria

1. **Coverage Floors:**
   - `packages/quizx-core`, `packages/game-core`, `packages/quiz-schema`: **>= 85%** line and branch coverage.
   - `apps/studio` services (`quiz-repository.ts`, `media-service.ts`, `editor-store.ts`) & `apps/viewer` (`game-store.ts`, `viewer-bridge.ts`): **>= 80%** line coverage.
2. **Security & Hostile `.quizx` Matrix:** 100% of `QUIZX_LIMITS` and `PackageValidationResult` error codes (`INVALID_ZIP`, `SIZE_EXCEEDED`, `TOO_MANY_ENTRIES`, `UNSAFE_PATH` incl. null bytes & backslash traversal, `MISSING_MANIFEST`, `MANIFEST_PARSE_ERROR`, `VERSION_INCOMPATIBLE`, `MISSING_QUIZ`, `QUIZ_PARSE_ERROR`, `QUIZ_SCHEMA_ERROR`, `CHECKSUM_MISMATCH`, `INVALID_MEDIA_ASSET`, `UNCOMPRESSED_SIZE_EXCEEDED`, `MISSING_ASSET`) have passing automated tests in both TypeScript and Rust.
3. **Cross-App Interoperability:**
   - Golden `.quizx` package containing all 6 question types, embedded media, `en`/`az` UTF-8 text, and SHA-256 checksum passes both TS `readQuizxPackage` and Rust `open_quizx_package`.
   - Playwright E2E covers all 6 question types, `individual`/`team`/`self_paced` modes, Studio `.quizx` re-import, and corrupt-file error handling.
4. **Zero Flakiness:** E2E and Vitest suites pass 3 consecutive runs without retries or fixed `setTimeout` sleeps.

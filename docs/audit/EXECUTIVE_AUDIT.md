# Quizora — Executive Technical & Product Audit

**Prepared by:** Agent 00 — Chief Architect & Executive Engineering Coordinator  
**Date:** 2026-12-08  
**Baseline:** `main` branch (`c:\Users\gulnar\Downloads\Quizora`, clean working tree)  
**Source Audits:** Consolidated from all 10 department audits in [`docs/audit/`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/)

---

## 1. Executive Project Assessment

Quizora has a **well-structured, genuinely local-first monorepo foundation** aligned with its _"Create. Export. Play."_ philosophy:

- **Zero-account, offline-capable architecture** using React 18, TypeScript (`strict: true`), Vite, Zustand, Dexie/IndexedDB (`apps/studio`), shared Zod schemas and game logic (`packages/*`), and Tauri 2 + Rust + bundled SQLite (`apps/viewer`).
- **Clean TypeScript & Test Baseline:** All 7 TypeScript projects pass `tsc --noEmit`; `apps/studio` and `apps/viewer` pass ESLint (`--max-warnings 0`); all 6 Vitest suites pass (`28/28` tests); and the Playwright E2E test passes (`1/1` against prebuilt `dist/`).

However, **Quizora is not yet release-ready as a Windows desktop product** and has **critical Studio-to-Viewer contract gaps**. Specifically, static code inspection and local test execution uncovered **four release-blocking (Critical) defect clusters**:

1. **Desktop `.quizx` Interoperability Breakage (`QUIZX-01`, `QUIZX-02`, `SEC-03`):**
   - `apps/viewer/src-tauri/src/quizx.rs` expects `formatName: "quizora-package"` and `quizChecksum`, whereas `docs/QUIZX-SPECIFICATION.md` and `@quizora/quizx-core` (`manifest.ts`, `package-io.ts`) write `format: "quizora-quizx"` and `checksum`.
   - **Impact:** 100% of `.quizx` packages exported by Studio fail to open via Viewer's native desktop file-open path (`open_quizx_file`), while browser-buffer opens succeed via `@quizora/quizx-core`.
2. **Tauri 2 Desktop Build & Security Blockers (`DESK-01`, `DESK-02`, `DESK-03`, `SEC-02`, `DEVOPS-02`):**
   - `apps/viewer/src-tauri/Cargo.toml` declares `[lib]` (`quizora_viewer_lib`) without `src/lib.rs`.
   - `apps/viewer/src-tauri/` lacks `capabilities/*.json` (required by Tauri 2 ACLs), while `tauri.conf.json` retains legacy `"fs": { "scope": { "allow": ["**"] } }`.
   - `tauri.conf.json` `devUrl` (`http://localhost:5173`) mismatches Vite's `strictPort` (`1420`).
3. **ZIP Bomb / Unbounded Decompression & CI Failure Masking (`SEC-01`, `DEVOPS-01`, `QA-01`):**
   - Both `readQuizxPackage` (`packages/quizx-core/src/package-io.ts`) and `open_quizx_package` (`apps/viewer/src-tauri/src/quizx.rs`) decompress/allocate entries _before_ enforcing `QUIZX_LIMITS`, and Rust `std::fs::read` loads the entire file before size checks.
   - `.github/workflows/ci.yml` masks Rust test failures (`cargo test --no-default-features || cargo check`) and lockfile drift (`pnpm install --frozen-lockfile || pnpm install`), and skips `pnpm lint`, `pnpm format:check`, and `pnpm test:e2e`.
4. **Data Integrity & Session History Corruption (`F-01`, `DESK-06`):**
   - Re-importing a `.quizx` package in Studio (`quiz-repository.ts:saveImportedPackage`) generates a new `quiz.id` on collision but reuses `mediaAsset.id` primary keys, stealing/overwriting media ownership from existing quizzes in IndexedDB.
   - Viewer SQLite `get_session_detail` (`apps/viewer/src-tauri/src/commands.rs`) returns hardcoded `accuracyPercent: 0` and `answers: []`, and `save_game_session` (`db.rs`) lacks a SQLite transaction.

---

## 2. Architecture & Technology Evaluation

### 2.1 Existing Architecture Verdict: **Preserve & Harden (No Rewrites)**

The monorepo split (`apps/studio`, `apps/viewer`, `packages/{quiz-schema,quizx-core,game-core,shared-types,ui}`) is sound and cleanly separates authoring, packaging, game rules, and desktop playback. **No technology migration is recommended.**

| Technology                               | Verdict                | Evidence & Rationale                                                                                                                                                                                |
| :--------------------------------------- | :--------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **pnpm + Vite + TS + React 18**          | **Keep**               | Fast builds, strict TS (`0` errors across 7 packages), zero-warning ESLint in both apps. Add `lint` scripts to `packages/*`.                                                                        |
| **Zustand**                              | **Keep**               | Lightweight and well-suited for `useEditorStore`, `useGameStore`, `useViewerStore`. Fix autosave debouncing/race in `editor-store.ts` and enforce state-machine guards in `game-store.ts`.          |
| **Dexie / IndexedDB (Studio)**           | **Keep**               | Ideal for local-first browser storage with binary `ArrayBuffer` media. Fix transaction boundaries, `QuotaExceededError` handling, and orphan media GC.                                              |
| **Tauri 2 + Rust + `rusqlite` (Viewer)** | **Keep**               | `rusqlite` `bundled` avoids external SQLite DLLs on Windows school PCs. Complete Tauri 2 migration (`capabilities/default.json`, `src/lib.rs`, `devUrl: 1420`, streaming `.quizx` protocol/reader). |
| **Zod (`@quizora/quiz-schema`)**         | **Keep**               | Strong runtime validation. Add `.superRefine()` referential integrity checks (`correctAnswerId`, duplicate IDs) and invoke validation on Rust IPC responses too.                                    |
| **JSZip (`@quizora/quizx-core`)**        | **Evaluate / Upgrade** | Works for valid packages, but `async('text'                                                                                                                                                         | 'uint8array')` buffers full entries before size checks. Replace or pair with streaming unzip (`fflate`) for ZIP-bomb resistance. |
| **Vitest + Playwright**                  | **Keep & Expand**      | Fast execution (`28/28` Vitest, `1/1` Playwright). Expand to hostile `.quizx`, `viewer-bridge.ts`, `@quizora/ui`, Rust golden-file tests, and 6-question-type E2E.                                  |

---

## 3. Cross-Cutting Technical Debt & Product Gaps

### 3.1 Studio-to-Viewer Product Contract Gaps

- **Themes (`P-02`, `UIUX-01`, `FE-03`):** Studio configures and previews 5 themes (`classic_blue`, `midnight`, `minimal_light`, `neon`, `classroom`), but Viewer never imports `getQuizTheme` or applies theme tokens.
- **Gameplay Settings (`P-02`, `FE-03`, `GE-05`):** `shuffleAnswers`, `showCorrectAnswer`, `showExplanation`, and `soundEnabled` are authored in Studio and stored in `quiz.json`, yet completely ignored in Viewer.
- **Presentation Mode (`P-01`, `UIUX-04`):** Fullscreen Presentation Mode is documented in `docs/PRD.md` and `docs/ROADMAP.md` but unimplemented in Viewer; Gameplay layout (`720px`, `16px` options) needs projector scaling and answer hotkeys.
- **Bilingual `en`/`az` Localization (`P-03`, `FE-02`):** Complete `TRANSLATIONS` exist in `@quizora/shared-types`, yet Viewer never imports `getTranslations` (making its `AZ/EN` button visually a no-op) and Studio's Dashboard/Editor are mostly hardcoded English.
- **Self-Paced Mode & Draft Lifecycle (`P-04`, `P-05`, `FE-01`):** `saveNow()` hardcodes `isDraft = true`; `jumpToQuestionSelfPaced` has no UI in `GameplayScreen.tsx`.

### 3.2 Game Engine Correctness Debt

- `useGameStore` bypasses `isValidTransition` and transitions `question -> answer_reveal` illegally (`GE-01`).
- `validateAnswer` defaults missing `true_false` submissions to `'false'`, scoring empty submissions as correct when `correctAnswer === 'false'` (`GE-02`).
- `calculatePoints` lacks an upper clamp on `timeRatio` for negative `responseTimeMs` (`GE-03`); `multiple_select` and `matching_pairs` divide by zero if `correctAnswerIds`/`pairs` are empty (`GE-04`).
- `MatchingInput` tracks used right-side items by string value instead of pair ID, breaking questions with duplicate right-side values (`GE-05`).

### 3.3 Security & Privacy Summary

- **Critical:** Pre-check ZIP decompression/allocation (`SEC-01`); Tauri `fs` scope `"**"` + missing `capabilities/*.json` (`SEC-02`).
- **High:** Rust/TS `.quizx` divergence (`SEC-03`); missing magic-byte inspection & actual extracted asset size checks (`SEC-04`); optional/skippable SHA-256 checksums & duplicate ZIP entries (`SEC-05`); Studio Google Fonts external requests + missing CSP (`SEC-06`).
- **Medium:** CSV formula injection in `resultsToCSV` (`SEC-07`); unprompted overwrite in `export_csv_file` (`SEC-08`); no bulk student-PII purge control (`SEC-09`); `'unsafe-inline'` in Tauri CSP (`SEC-10`).

### 3.4 Test Coverage Assessment (Observed 2026-12-08)

| Suite                       | Command                      | Observed Result                                               | Assessment                                                   |
| :-------------------------- | :--------------------------- | :------------------------------------------------------------ | :----------------------------------------------------------- |
| TypeScript (`tsc --noEmit`) | `corepack pnpm -r typecheck` | **Passed** (7/7 packages)                                     | Strong type safety                                           |
| ESLint (`--max-warnings 0`) | `corepack pnpm -r lint`      | **Passed** (2/2 apps; 5 packages lack script)                 | Add `lint` to `packages/*`                                   |
| Prettier (`format:check`)   | `corepack pnpm format:check` | **Failed** (62 files)                                         | Not gated in CI                                              |
| Vitest (`-r test`)          | `corepack pnpm -r test`      | **Passed** (`28/28` across 6 packages; `@quizora/ui` skipped) | Shallow UI, bridge, & hostile `.quizx` coverage              |
| Playwright E2E              | `npx playwright test`        | **Passed** (`1/1`, 19.6s)                                     | Only 1 happy-path test; omitted from CI                      |
| Rust (`cargo test`)         | `cargo test`                 | **Not Run** (`cargo` absent locally)                          | 4 unit tests exist; CI masks failures via `\|\| cargo check` |

---

## 4. Department Audit Index

- [`PRODUCT_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/PRODUCT_AUDIT.md) — Agent 01
- [`UI_UX_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/UI_UX_AUDIT.md) — Agent 02
- [`FRONTEND_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/FRONTEND_AUDIT.md) — Agent 03
- [`DATA_STORAGE_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/DATA_STORAGE_AUDIT.md) — Agent 04
- [`GAME_ENGINE_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/GAME_ENGINE_AUDIT.md) — Agent 05
- [`DESKTOP_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/DESKTOP_AUDIT.md) — Agent 06
- [`QUIZX_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/QUIZX_AUDIT.md) — Agent 07
- [`SECURITY_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/SECURITY_AUDIT.md) — Agent 08
- [`QA_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/QA_AUDIT.md) — Agent 09
- [`DEVOPS_AUDIT.md`](file:///c:/Users/gulnar/Downloads/Quizora/docs/audit/DEVOPS_AUDIT.md) — Agent 10

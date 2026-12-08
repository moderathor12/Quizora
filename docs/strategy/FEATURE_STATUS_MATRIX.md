# Quizora — Complete Feature Status Matrix

**Owner:** Agent 00 — Chief Architect (consolidated from Agents 01–10)  
**Date:** 2026-12-08  
**Classification Key:**
- **Implemented and verified:** Code exists, wired end-to-end, covered by passing automated tests.
- **Implemented but insufficiently tested:** Code exists and wired, but lacks edge-case, E2E, or desktop runtime verification.
- **Partially implemented:** Core logic or one side exists, but UI wiring, contract parity, or safety checks are incomplete.
- **Documented but not implemented:** Promised in `docs/PRD.md`, `docs/ROADMAP.md`, or `docs/DESIGN-SYSTEM.md`, but absent in code.
- **Missing:** Needed for reliable classroom/local-first workflow, not yet implemented or specified.
- **Unknown:** Cannot be verified without a Windows + Rust/Tauri 2 runtime environment.

| Domain | Feature / Capability | Classification | Evidence (Files & Symbols) | Key Gap / Action Required |
| :--- | :--- | :--- | :--- | :--- |
| **Studio** | Zero-account local authoring (Dexie/IndexedDB) | **Implemented and verified** | `apps/studio/src/services/database.ts`, `quiz-repository.ts`, `studio.test.tsx`, `tests/e2e/studio-to-viewer.spec.ts` | Add `QuotaExceededError` & persistence failure handling. |
| **Studio** | 6 Question Types (MC, T/F, MS, Image, FIB, Matching) | **Implemented but insufficiently tested** | `apps/studio/src/components/editor/EditorLayout.tsx`, `QuestionEditor.tsx`, `apps/viewer/src/viewer.test.tsx` | E2E only tests MC + Image; add E2E for all 6 types. |
| **Studio** | Reorder, duplicate, undo/redo, keyboard shortcuts | **Implemented and verified** | `apps/studio/src/app/editor-store.ts`, `EditorLayout.tsx`, `studio.test.tsx` | Fix `duplicateQuestion` shallow-cloning nested option/pair IDs; coalesce typing undo snapshots. |
| **Studio** | Autosave & Draft/Ready lifecycle | **Partially implemented** | `apps/studio/src/app/editor-store.ts` (`saveNow`, `useEditorStore.subscribe`) | Fix broken debounce, in-flight dirty race, and hardcoded `isDraft: true`. |
| **Studio** | Media Assets (Image, Audio, Video) & Media Library | **Partially implemented** | `MediaUploader.tsx`, `MediaLibraryPage.tsx`, `media-service.ts` | Fix Blob URL leak in `MediaLibraryPage`; block/clean up dangling quiz refs on delete; GC orphaned blobs. |
| **Studio** | Question Library (cross-quiz reuse) | **Partially implemented** | `apps/studio/src/pages/QuestionLibraryPage.tsx` (`handleCopyToQuiz`) | Clone `MediaAssetRecord` and regenerate nested option/pair IDs on copy. |
| **Studio** | Interactive Quiz Preview | **Implemented but insufficiently tested** | `apps/studio/src/components/editor/QuizPreviewModal.tsx` | Fix timer auto-submit, non-image media preview, and `matching_pairs` right-side shuffling. |
| **Studio** | `.quizx` Export & Import | **Partially implemented** | `quiz-repository.ts` (`exportQuizPackage`, `saveImportedPackage`) | Fix `mediaAsset.id` collision on re-import (`F-01`); verify media binary presence before export. |
| **Studio** | 100% Offline Authoring (no external network) | **Partially implemented** | `apps/studio/index.html` (Google Fonts link), `vite.config.ts` | Self-host `Inter` font; add CSP & optional PWA/Service Worker. |
| **Studio** | Mobile / Narrow Viewport Navigation (`<= 768px`) | **Partially implemented** | `apps/studio/src/components/layout/AppLayout.module.css` | Sidebar is `display: none` with no mobile drawer/menu fallback. |
| **Format** | `.quizx` TypeScript Reader/Writer (`@quizora/quizx-core`) | **Partially implemented** | `packages/quizx-core/src/package-io.ts`, `manifest.ts` | Enforce streaming ZIP-bomb limits before allocation; reject `\0`/`.html`/`.exe` in `assets/`; fix `viewerVersion` check. |
| **Format** | `.quizx` Rust Parser (`quizx.rs`) | **Partially implemented** | `apps/viewer/src-tauri/src/quizx.rs` | **Broken contract:** checks `formatName: "quizora-package"` & `quizChecksum` instead of `format: "quizora-quizx"` & `checksum`; lacks schema/allowlist/streaming limits. |
| **Format** | `.quizx` Cross-Runtime Golden Conformance | **Missing** | `packages/quizx-core`, `apps/viewer/src-tauri/src/quizx.rs` | Add shared golden `.quizx` & hostile-fixture suite tested by both TS and Rust. |
| **Engine** | Deterministic & Time-Bonus Scoring | **Partially implemented** | `packages/game-core/src/scoring.ts` (`calculatePoints`, `validateAnswer`) | Fix `true_false` missing submission defaulting to `'false'`, unclamped negative `responseTimeMs`, and div-by-zero on empty sets. |
| **Engine** | State Machine & Phase Guards | **Partially implemented** | `packages/game-core/src/game-state.ts`, `apps/viewer/src/game-engine/game-store.ts` | Align `VALID_TRANSITIONS` with `question -> answer_reveal` and enforce `isValidTransition` in `useGameStore`. |
| **Viewer** | Individual & Team Modes | **Implemented but insufficiently tested** | `ModeSelectionScreen.tsx`, `game-store.ts`, `LeaderboardScreen.tsx` | Clarify/implement team-member aggregation; render tie-aware `rank`; guard empty quizzes (`0` questions). |
| **Viewer** | Self-Paced Mode Navigation | **Partially implemented** | `game-store.ts` (`jumpToQuestionSelfPaced`), `GameplayScreen.tsx` | Add question-navigator strip and duplicate-submission guard in `GameplayScreen.tsx`. |
| **Viewer** | 5 Data-Driven Themes (`getQuizTheme`) | **Documented but not implemented** | `docs/DESIGN-SYSTEM.md`, `packages/shared-types/src/themes.ts` | Viewer ignores `quiz.settings.theme`; wire tokens + contrast-safe `textOnPrimary`. |
| **Viewer** | Quiz Settings (`shuffleAnswers`, `showCorrectAnswer`, `showExplanation`, `soundEnabled`) | **Documented but not implemented** | `QuizSettingsPanel.tsx` vs `GameplayScreen.tsx` / `game-store.ts` | Enforce all 4 authored settings in Viewer. |
| **Viewer** | Fullscreen Presentation Mode & Projector Ergonomics | **Documented but not implemented** | `docs/PRD.md`, `docs/ROADMAP.md`, `GameplayScreen.tsx` | Add Fullscreen toggle (`F11` + Tauri `setFullscreen`), fluid `clamp()` projector typography, and answer hotkeys. |
| **i18n** | English & Azerbaijani Localization (`en`/`az`) | **Partially implemented** | `packages/shared-types/src/i18n.ts`, `HomeScreen.tsx`, `DashboardPage.tsx` | Wire `getTranslations` in all 7 Viewer screens and remaining Studio pages/editor. |
| **Desktop** | Tauri 2 Windows Build & Capabilities ACL | **Documented but not implemented** | `apps/viewer/src-tauri/Cargo.toml`, `tauri.conf.json` | Add `src/lib.rs`, `capabilities/default.json`, remove `fs.scope: "**"`, fix `devUrl` (`1420`). |
| **Desktop** | Native Drag-Drop, Startup File, Single Instance | **Partially implemented** | `apps/viewer/src/services/drag-drop.ts`, `src-tauri/src/main.rs` | Use Tauri `onDragDropEvent`, case-insensitive `.quizx` arg, `tauri-plugin-single-instance`, and error UI. |
| **Desktop** | SQLite Session Persistence & CSV Export | **Partially implemented** | `apps/viewer/src-tauri/src/db.rs`, `commands.rs`, `game-core/src/results.ts` | Fix stubbed `get_session_detail` (`0%` accuracy, `answers: []`), add SQLite transactions, and sanitize CSV formula injection. |
| **Desktop** | Windows 10/11 School PC Offline Installer | **Unknown** | `apps/viewer/src-tauri/tauri.conf.json`, `.github/workflows/build-viewer.yml` | Configure offline WebView2 (`embedBootstrapper`), non-admin NSIS (`currentUser`), and test on Windows 10/11. |
| **DevOps** | CI Gates, Versioning & Release Hygiene | **Partially implemented** | `.github/workflows/{ci,build-viewer,deploy-studio}.yml` | Remove `\|\| cargo check` and `\|\| pnpm install`; add `lint`, `format:check`, `test:e2e`, `Cargo.lock`, and unified version `1.0.0`. |

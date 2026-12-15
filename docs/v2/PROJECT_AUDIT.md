# Quizora 2.0 — Project & Environment Audit (Phase 0)

**Date:** 2026-12-13  
**Branch:** `quizora_master_rebuild`  
**Audit Scope:** Existing Quizora 1.x repository, `.quizx` v1.0 specification, assets, tests, business logic, design references, Git history, and local Windows build environment.

---

## 1. Repository & Git History Summary

The repository on branch `quizora_master_rebuild` (HEAD `efb270c`) contains Quizora 1.x, a `pnpm` monorepo with:
- `apps/studio`: React 18 + TypeScript + Vite + Zustand + Dexie (IndexedDB) web authoring SPA.
- `apps/viewer`: Tauri 2 + React + TypeScript + Rust (`apps/viewer/src-tauri`) Windows desktop player.
- `packages/quiz-schema`: Canonical Zod schemas for `Quiz`, `Question` (6 types), `QuizSettings`, `MediaAsset`, `QuizTheme`.
- `packages/quizx-core`: `.quizx` v1.0 ZIP reader/writer, manifest schema, path safety, and version compatibility checks.
- `packages/game-core`: Game phase state machine (`idle -> ready -> question -> answering -> answer_reveal -> leaderboard -> results`), timer, deterministic/time-bonus scoring, answer validators, leaderboard, and CSV results.
- `packages/shared-types`: Data-driven themes (`classic_blue`, `midnight`, `minimal_light`, `neon`, `classroom`) and localization (`en`, `az`).
- `packages/ui`: Brand logo (`QuizoraLogo`), CSS design tokens (`tokens.css`), and React UI primitives.
- `tests/e2e/studio-to-viewer.spec.ts`: Playwright E2E test for Studio export to Viewer playback.
- `docs/`: `PRD.md`, `ARCHITECTURE.md`, `QUIZX-SPECIFICATION.md`, `DATA-MODEL.md`, `DESIGN-SYSTEM.md`, `SECURITY.md`, `API-SPEC.md`, `ROADMAP.md`, plus `docs/audit/` and `docs/strategy/`.

Recent commits:
- `9176972`: Initial Quizora ecosystem (Studio, Viewer, `.quizx` core, shared packages).
- `f6cb099`: ESLint, Tauri icons, Rust unit tests.
- `5770889`: Playwright E2E test for Studio export to Viewer playback.
- `5ddf0bc`: Milestone 1 stabilization and security fixes.
- `efb270c`: Design system foundation and interaction tests.

---

## 2. Existing `.quizx` Format Audit

Documented in `docs/QUIZX-SPECIFICATION.md` and implemented in `packages/quizx-core/src/manifest.ts` and `apps/viewer/src-tauri/src/quizx.rs`:
- **Container:** Standard ZIP archive with `.quizx` extension, UTF-8 JSON payloads.
- **Layout:**
  - `manifest.json`
  - `quiz.json`
  - `assets/images/*`, `assets/audio/*`, `assets/videos/*`
- **Manifest fields (v1.0):**
  - `format`: `"quizora-quizx"`
  - `formatVersion`: `"1.0"` (`major.minor`)
  - `packageId`: UUID string
  - `title`, `author` (opt), `description` (opt)
  - `createdAt`, `exportedAt`: ISO-8601
  - `engineVersion`, `minimumViewerVersion`: semver strings
  - `contentFile`: `"quiz.json"`
  - `checksum`: optional 64-char hex SHA-256 of `quiz.json`
  - `questionCount`: integer
  - `hasMedia`: boolean
- **Compatibility Policy:** Major version mismatch -> `VERSION_INCOMPATIBLE` (hard reject); Minor version difference -> `VERSION_WARNING` (compatible with warning).
- **Security Limits:**
  - Max compressed size: 500 MB
  - Max uncompressed size: 1 GB
  - Max entry count: 1,000
  - Max JSON size (`manifest.json`, `quiz.json`): 10 MB each
  - Max path length: 260 characters
  - Max compression ratio: 100:1 (for entries > 1 MB)
  - Central directory pre-validation against duplicate entries, path traversal (`..`, `\`, `:`, `\0`, leading `/`), and forbidden extensions (`.html`, `.htm`, `.js`, `.mjs`, `.exe`, `.bat`, `.cmd`, `.ps1`, `.sh`, `.vbs`).

**Preservation Requirement:** Quizora 2.0 must remain 100% backward-compatible with `.quizx` v1.0 files produced by Quizora 1.x while supporting clean v1.1+ / v2.0 extensions (e.g., new question types: `short_answer`, `ordering`, `poll`, `open_ended`).

---

## 3. Existing Useful Rust & Business Logic

1. **`apps/viewer/src-tauri/src/quizx.rs` (814 lines):**
   - Already implements raw ZIP End-of-Central-Directory (EOCD) and Central Directory (CD) parsing to detect duplicate entry names before `zip::ZipArchive` can collapse them.
   - Implements streaming bounded decompression, SHA-256 checksum verification, and path/extension validation.
   - **Reuse in 2.0:** Port and generalize into `crates/quizora-quizx` with both reader and atomic writer, plus typed `Manifest` and `Quiz` deserialization.
2. **`apps/viewer/src-tauri/src/db.rs`:**
   - Uses `rusqlite` (`bundled`) with `PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;` and tables `sessions`, `session_participants`, `question_results`.
   - **Reuse in 2.0:** Expand into `crates/quizora-storage` with versioned migrations covering Studio entities (quizzes, questions, answers, categories, tags, media assets, templates, recent activity, settings) and Viewer session/results entities.
3. **`packages/quiz-schema/src/quiz.schema.ts` & `packages/game-core/src/scoring.ts`, `game-state.ts`:**
   - Well-defined 6 question types (`multiple_choice`, `true_false`, `multiple_select`, `image_question`, `fill_in_the_blank`, `matching_pairs`), deterministic + time-bonus scoring (`TIME_BONUS_MULTIPLIER = 0.5`), and explicit state machine (`idle -> ready -> question -> answering -> answer_reveal -> leaderboard -> results`).
   - **Reuse in 2.0:** Port directly to strongly typed Rust enums/structs in `crates/quizora-schema` and `crates/quizora-quiz-engine`, and add the 4 additional 2.0 question types (`short_answer`, `ordering`, `poll`, `open_ended`).
4. **Existing Icons (`apps/viewer/src-tauri/icons/`):**
   - Contains `icon.ico`, `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.icns`.

---

## 4. Environment Audit (Windows x64)

- **OS:** Windows (x86_64)
- **Rust Toolchain:** Not pre-installed at audit start; installing `Rustlang.Rustup` (`stable-x86_64-pc-windows-msvc`) via `winget`.
- **C/C++ Build Tools & Windows SDK:** Neither Visual Studio Build Tools (`cl.exe`, Windows SDK) nor MinGW/LLVM were found pre-installed. Compiling `rusqlite` (`bundled` SQLite C amalgamation) and `slint` on Windows requires either MSVC Build Tools (`Microsoft.VisualStudio.2022.BuildTools` with C++ workload) or a GNU/LLVM toolchain.
- **Windows Installer Tools:** Neither WiX Toolset nor NSIS nor Inno Setup were found pre-installed; will need to be installed or configured in Phase 9.
- **Preservation Decision:** Existing v1.x files (`apps/studio`, `apps/viewer`, `packages/*`, `docs/*`) are preserved untouched during the Quizora 2.0 buildout. New Quizora 2.0 crates live in `crates/`, new native apps in `apps/quizora-studio/` and `apps/quizora-viewer/`, and v2.0 docs in `docs/v2/`.

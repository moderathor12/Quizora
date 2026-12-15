# Quizora 2.0 — Migration Plan (v1.x to v2.0)

## 1. Strategy

Quizora 2.0 replaces the TypeScript/React/Tauri 1.x implementation with a pure Rust + Slint native desktop architecture while preserving 100% compatibility with `.quizx` v1.0 packages.

## 2. Preservation & Coexistence

- Existing v1.x directories (`apps/studio`, `apps/viewer`, `packages/*`) remain untouched in the repository until v2.0 reaches feature parity and explicit authorization is given to archive/remove v1.x.
- New v2.0 code lives cleanly in `crates/`, `apps/quizora-studio/`, and `apps/quizora-viewer/`.

## 3. Component Mapping

| Quizora 1.x Module | Quizora 2.0 Crate / App | Migration Notes |
|---|---|---|
| `@quizora/quiz-schema` (Zod) | `crates/quizora-schema` | Strongly typed Rust enums/structs; add `ShortAnswer`, `Ordering`, `Poll`, `OpenEnded` while deserializing v1.0 `image_question` and all 6 v1.0 types. |
| `@quizora/quizx-core` + `apps/viewer/src-tauri/src/quizx.rs` | `crates/quizora-quizx` | Consolidate into one canonical Rust implementation with EOCD/CD duplicate detection, streaming bounds, and atomic export. |
| `@quizora/game-core` | `crates/quizora-quiz-engine` + `crates/quizora-presentation` | Port state machine, timer, scoring (`TIME_BONUS_MULTIPLIER = 0.5`), validators, and leaderboard. |
| `apps/viewer/src-tauri/src/db.rs` + Studio Dexie | `crates/quizora-storage` | Unified SQLite schema with versioned migrations for quizzes, questions, answers, categories, tags, media, templates, sessions, and settings. |
| `@quizora/ui` (`tokens.css`) | `crates/quizora-design-system` + `crates/quizora-ui` | Translate to Antigravity-inspired Slint dark & light themes + reusable desktop components. |
| `apps/studio` (React) | `apps/quizora-studio` | Native Slint multi-panel Studio app. |
| `apps/viewer` (Tauri + React) | `apps/quizora-viewer` | Native Slint classroom Viewer app. |

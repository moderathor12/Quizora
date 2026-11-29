# Quizora — System Architecture

## Monorepo Overview

Quizora uses a `pnpm` workspace monorepo separating authoring (`apps/studio`), offline desktop playback (`apps/viewer`), and shared canonical logic (`packages/*`).

## System Boundaries

- **Quizora Studio (`apps/studio`)**: Pure client-side SPA built with React, TypeScript, Vite, Zustand, and Dexie (IndexedDB). Deployed statically to GitHub Pages using `HashRouter` and configurable `VITE_BASE_URL` for subpath compatibility. Storage operations live behind repository abstractions (`src/services/*`) so optional future cloud sync can be added without rewriting UI components.
- **Quizora Viewer (`apps/viewer`)**: Tauri 2 Windows desktop application (React + TypeScript frontend + Rust native backend). Reads `.quizx` ZIP archives in Rust (or via `quizx-core` in browser/test environments), validates paths/limits/schemas, renders media safely, runs gameplay via `@quizora/game-core`, and persists session history in local SQLite (`sessions`, `participants`, `question_results`).
- **Shared Packages**:
  - `@quizora/quiz-schema`: Canonical Zod schemas and readiness validators.
  - `@quizora/quizx-core`: `.quizx` manifest schema, path safety, compatibility policy, ZIP reader & writer.
  - `@quizora/game-core`: Explicit game phase state machine, timer state, deterministic & time-bonus scoring, answer validators for all 6 question types, leaderboard & CSV results.
  - `@quizora/shared-types`: Themes (`QUIZ_THEMES`), localization dictionaries (`en`, `az`), and shared types.
  - `@quizora/ui`: Brand logo variants (`QuizoraLogo`) and shared dialogs (`ConfirmDialog`).

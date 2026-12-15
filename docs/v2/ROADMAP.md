# Quizora 2.0 — Development Roadmap

- **Phase 0 — Repository & Environment Audit:** Audit existing repo, `.quizx` spec, assets, and Windows Rust environment. Produce `PROJECT_AUDIT.md`, `ARCHITECTURE.md`, `TECH_STACK.md`, `MIGRATION_PLAN.md`, `ROADMAP.md`, `DEVELOPMENT_STATUS.md`.
- **Phase 1 — Technical Foundation:** Cargo workspace, crate boundaries, `thiserror`/`anyhow`, `tracing`, minimal Slint entry points for `quizora-studio` and `quizora-viewer`, Windows build verification.
- **Phase 2 — Design System:** Antigravity-inspired Dark & Light themes, typography, 4px grid tokens, shared Slint components (shell, titlebar, sidebar, buttons, inputs, dialogs, command palette, toast), About screen with Slint attribution.
- **Phase 3 — Core Engine:** Strongly typed `quizora-schema` (9+1 question types), validation rules, deterministic + time-bonus scoring, timer, game state machine, `.quizx` serialization/deserialization.
- **Phase 4 — Storage:** SQLite schema with migrations, transactions, foreign keys, indexes, Studio CRUD, Viewer session history, autosave, backup/restore, recent files.
- **Phase 5 — Studio:** Workspace, Dashboard, Quiz Library, multi-panel Quiz Editor (explorer, content editor, inspector, toolbar), Media Library, Templates, Preview.
- **Phase 6 — Viewer:** Home, Quiz Info, Presentation Engine (16:9 & fullscreen), Results, Leaderboard.
- **Phase 7 — Import / Export & Security:** `.quizx` v1.0 compatibility, hostile/malformed archive tests, bounded resource limits, atomic exports.
- **Phase 8 — Polish:** Transitions, keyboard shortcuts, context menus, empty/loading/error states, accessibility, performance & software-rendering fallback.
- **Phase 9 — Windows Release:** Release builds, `.exe` metadata & icons, Windows installer, `.quizx` file association, install/upgrade/uninstall verification, third-party license inventory.

# Quizora 2.0 — Software Architecture

## 1. Workspace Layout

Quizora 2.0 is a modular Cargo Workspace separating shared domain/infrastructure crates from the two independent desktop applications:

```text
quizora/
├── Cargo.toml                  # Workspace root + shared dependency pins
├── apps/
│   ├── quizora-studio/         # Independent authoring desktop app (Slint)
│   └── quizora-viewer/         # Independent classroom player desktop app (Slint)
├── crates/
│   ├── quizora-common/         # Shared errors, paths, logging, app metadata
│   ├── quizora-schema/         # Strongly typed Quiz, Question (9+1 types), Settings, Media models
│   ├── quizora-quiz-engine/    # Deterministic scoring, timer, answer validation, game state machine
│   ├── quizora-quizx/          # .quizx ZIP archive reader, atomic writer, CD/path/bomb security
│   ├── quizora-media/          # Media asset validation, MIME/size checks, thumbnail/cache helpers
│   ├── quizora-storage/        # SQLite schema, migrations, Studio & Viewer repositories, backup/restore
│   ├── quizora-settings/       # Per-user app settings, theme preference, recent files
│   ├── quizora-import-export/  # High-level .quizx import/export orchestration & atomic replacement
│   ├── quizora-presentation/   # Shared presentation controller used by both Viewer & Studio Preview
│   ├── quizora-core/           # Application services, Undo/Redo command stack, autosave coordinator
│   ├── quizora-design-system/  # Antigravity-inspired Slint theme tokens (Dark & Light) & typography
│   └── quizora-ui/             # Reusable Slint components (shell, sidebar, inspector, dialogs, toast)
└── docs/v2/                    # Quizora 2.0 architecture, audit, migration, and roadmap docs
```

## 2. Dependency Rules (Acyclic Graph)

1. `quizora-common` -> (no internal deps)
2. `quizora-schema` -> `quizora-common`
3. `quizora-quiz-engine` -> `quizora-schema`, `quizora-common`
4. `quizora-media` -> `quizora-schema`, `quizora-common`
5. `quizora-quizx` -> `quizora-schema`, `quizora-media`, `quizora-common`
6. `quizora-storage` -> `quizora-schema`, `quizora-common`
7. `quizora-settings` -> `quizora-common`
8. `quizora-import-export` -> `quizora-quizx`, `quizora-storage`, `quizora-media`, `quizora-schema`, `quizora-common`
9. `quizora-presentation` -> `quizora-quiz-engine`, `quizora-schema`, `quizora-common`
10. `quizora-core` -> `quizora-schema`, `quizora-quiz-engine`, `quizora-storage`, `quizora-import-export`, `quizora-settings`, `quizora-presentation`, `quizora-common`
11. `quizora-design-system` -> (Slint tokens only)
12. `quizora-ui` -> `quizora-design-system`
13. `quizora-viewer` -> `quizora-presentation`, `quizora-quizx`, `quizora-storage`, `quizora-settings`, `quizora-schema`, `quizora-ui`, `quizora-design-system`, `quizora-common` (NO Studio-specific dependency)
14. `quizora-studio` -> `quizora-core`, `quizora-ui`, `quizora-design-system`, `quizora-common`

## 3. State & Threading Model

- **UI Thread (Slint):** Renders `.slint` views, binds to Rust `ModelRc` models, dispatches user commands. Zero business logic in `.slint`.
- **Domain / Service Layer (`quizora-core`, `quizora-presentation`):** Owns `QuizDocument`, `UndoRedoStack`, `AutosaveCoordinator`, and `PresentationSession`.
- **Background Worker Thread(s):** File I/O (`.quizx` import/export), SQLite writes, and media hashing run off the UI thread with channel/weak-handle callbacks (`slint::invoke_from_event_loop`).

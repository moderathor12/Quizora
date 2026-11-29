# Quizora

**Create. Export. Play.**

Quizora is a local-first interactive educational quiz platform designed for classrooms and institutions with or without reliable internet access.

## Ecosystem

1. **Quizora Studio** (`apps/studio`) — Web-based quiz authoring application (React, TypeScript, Vite, Dexie/IndexedDB). Hosted statically on GitHub Pages.
2. **Quizora Viewer** (`apps/viewer`) — Standalone Windows desktop quiz player (Tauri 2, Rust, React, TypeScript, SQLite). Works completely offline without signing in.
3. **Quizora Package Format (`.quizx`)** (`packages/quizx-core`) — Portable, ZIP-based, versioned, validated quiz package format connecting Studio and Viewer.
4. **Shared Core** (`packages/quiz-schema`, `packages/game-core`, `packages/shared-types`, `packages/ui`) — Canonical Zod schemas, deterministic scoring & state-machine game engine, themes, i18n (`en`, `az`), and UI primitives.

## Quick Start

### Prerequisites

- **Node.js** >= 18 (tested on Node 24)
- **pnpm** >= 8 (`corepack pnpm` is supported out of the box)
- **Rust** + **Tauri 2 prerequisites** (for building the Windows desktop binary of Quizora Viewer)

### Development

```bash
# Install dependencies across all workspaces
corepack pnpm install

# Build shared workspace packages
corepack pnpm build:packages

# Run Quizora Studio in development mode
corepack pnpm dev:studio

# Run Quizora Viewer frontend in development mode
corepack pnpm dev:viewer

# Run all type checks and tests
corepack pnpm typecheck
corepack pnpm test
```

## Repository Structure

```text
quizora/
├── apps/
│   ├── studio/          # Web quiz authoring app (GitHub Pages)
│   └── viewer/          # Windows desktop player (Tauri 2 + Rust + SQLite)
├── packages/
│   ├── quiz-schema/     # Canonical Quiz & Question Zod schemas
│   ├── quizx-core/      # .quizx reader, writer, manifest & security validation
│   ├── game-core/       # Game state machine, timer, scoring & results
│   ├── shared-types/    # Data-driven themes, i18n (en/az), shared types
│   └── ui/              # Shared brand logo & UI primitives
├── docs/                # Architecture, PRD, .quizx spec, security & design docs
├── tests/               # Cross-application end-to-end integration tests
└── .github/workflows/   # CI, Studio Pages deploy, Viewer Windows build
```

## Documentation

- [Product Requirements (PRD)](docs/PRD.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [`.quizx` File Format Specification](docs/QUIZX-SPECIFICATION.md)
- [Data Model & Storage](docs/DATA-MODEL.md)
- [Design System](docs/DESIGN-SYSTEM.md)
- [Security & Privacy](docs/SECURITY.md)
- [API & IPC Specification](docs/API-SPEC.md)
- [Roadmap](docs/ROADMAP.md)

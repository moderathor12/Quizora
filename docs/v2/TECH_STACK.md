# Quizora 2.0 — Technology Stack

**Target Platform:** Windows 10 (22H2+ x64) & Windows 11 (x64)  
**Architecture:** Pure Rust + Slint Native Desktop (Zero JavaScript, Zero WebView, Zero Electron)

---

## 1. Core Language & Workspace

| Component | Choice | Version / Notes |
|---|---|---|
| Language | Rust (stable) | Edition 2021, `x86_64-pc-windows-msvc` |
| Build & Workspace | Cargo Workspace | Root `Cargo.toml` with `workspace.dependencies` |
| Serialization | `serde`, `serde_json` | `1.x` (`derive` feature) |
| Error Handling | `thiserror`, `anyhow` | `2.x` (`thiserror`) for typed library errors, `1.x` (`anyhow`) for app boundaries |
| Logging / Diagnostics | `tracing`, `tracing-subscriber` | `0.1` / `0.3` with file + stderr appender |
| Identifiers & Time | `uuid` (`v4`, `serde`), `chrono` (`serde`) | Canonical UUIDv4 IDs & ISO-8601 timestamps |

## 2. Native Desktop UI

| Component | Choice | Version / Notes |
|---|---|---|
| UI Framework | `slint` + `slint-build` | `1.9` (Royalty-Free license with About-screen attribution) |
| Rendering Backend | Slint Winit + FemtoVG / Skia / Software fallback | Supports GPU and older integrated graphics fallback |
| UI Architecture | Custom `.slint` components + Rust `ModelRc` / callbacks | Zero business logic in `.slint` |

## 3. Storage & File Format

| Component | Choice | Version / Notes |
|---|---|---|
| Database | SQLite via `rusqlite` | `0.32` with `bundled` feature (no external DLLs) |
| Migrations | Custom versioned SQL migration runner (`PRAGMA user_version`) | Transactional, `PRAGMA foreign_keys = ON`, WAL mode |
| Archive Format | `zip` | `2.x` with `deflate` |
| Integrity | `sha2`, `hex` | `0.10` / `0.4` for SHA-256 verification |
| Native Dialogs | `rfd` | `0.15` for native Windows file open/save dialogs |
| App Directories | `directories` | `5.x` / `6.x` for per-user `%LOCALAPPDATA%` / `%APPDATA%` |

## 4. Testing & Quality Gates

- `cargo check --workspace`
- `cargo fmt --all -- --check`
- `cargo clippy --workspace --all-targets -- -D warnings`
- `cargo test --workspace`
- `tempfile` (`3.x`) for isolated filesystem/DB/archive tests

## 5. Windows Packaging & Distribution

- Windows resource embedding (`winres` / `embed-resource`) for `.exe` icon & version metadata
- Inno Setup / WiX Toolset for per-user / machine Windows installer, Start Menu shortcuts, and `.quizx` file association (`Open With`)

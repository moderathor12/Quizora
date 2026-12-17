# Quizora 2.0.0 — Release Notes

**Release Date:** 2026-12-17  
**Branch / Commit:** `quizora_master_rebuild` (`c0aa738` + release validation docs)  
**Target Platform:** Windows 10 (22H2+) x64 & Windows 11 x64

---

## What's New in Quizora 2.0.0

Quizora 2.0 is a ground-up native Rust + Slint desktop rebuild of the Quizora ecosystem, replacing the WebView/JavaScript frontend with two independent, offline-first native Windows applications sharing a unified Rust core:

1. **Quizora Studio (`quizora-studio.exe`)**
   - Native Antigravity-inspired Dark & Light desktop UI (`quizora-design-system`, `quizora-ui`).
   - Dashboard, Quiz Library (search, favorites, archive/unarchive, delete confirmation), Templates (`Save as Template` & `Use Template`), and Media Library (`PNG`, `JPG`, `WebP`, `GIF`, `MP3`, `WAV`, `OGG`, `MP4`, `WebM`).
   - Multi-panel Quiz Editor supporting all 9 question types (Multiple Choice, True/False, Multiple Select, Short Answer, Fill in the Blank, Matching Pairs, Ordering, Poll, Open-ended) plus legacy `image_question` compatibility.
   - Undo/Redo stack, Question Inspector (points, time limit, difficulty, explanation, option randomization), Quiz Settings modal, Quiz Preview (`PresentationController`), and `.quizx` export/import.

2. **Quizora Viewer (`quizora-viewer.exe`)**
   - 100% offline classroom presentation player with 16:9 stage and Fullscreen (`F11`) mode.
   - `.quizx` file picker, CLI / Windows shell file-association open, recent files, and SQLite session history.
   - Live 250ms countdown timer, deterministic + time-bonus scoring, answer reveal with explanations, Results summary, ranked Leaderboard, and Restart.

3. **`.quizx` Security & Storage**
   - Raw ZIP Central Directory pre-validation, path/extension allowlist, bounded streaming decompression, SHA-256 checksum verification, schema validation, and deterministic atomic export.
   - Normalized SQLite storage (`PRAGMA journal_mode=WAL`, `PRAGMA foreign_keys=ON`) with versioned migrations and online backup/restore.

## Known Limitations

- **Windows 11 Verification:** Automated and installation tests were executed on Windows 10 Home 22H2 (Build 19045); Windows 11 clean-environment testing is pending.
- **Upgrade Path:** Fresh install and uninstall were verified; in-place upgrade from a prior installed version was not executed because no prior Quizora 2.0 release was installed.
- **Accessibility & Media Thumbnails:** Slint 1.9 screen-reader accessibility tree (`accesskit`) has not been audited with NVDA/Narrator; Studio Media Library displays asset metadata rather than inline image/video thumbnails; toast notifications require clicking `×` to dismiss.
- **Code Signing:** Release binaries and installer are unsigned (Windows SmartScreen may prompt on untrusted downloads).

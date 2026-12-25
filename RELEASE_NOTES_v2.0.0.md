# Quizora Desktop 2.0.0 — Release Notes

**Release Date:** 2026-12-25  
**Branch / Base Commit:** `quizora_master_rebuild` (`27e594d` + approved A+C Hybrid redesign & final packaging)  
**Target Platform:** Windows 10 (22H2+) x64 & Windows 11 x64  
**Visual Baseline:** Direction 4 — **A+C Hybrid** (Linear Precision layout & hairline dividers + Quizora Deep-Navy brand identity)

---

## What's New in Quizora 2.0.0

Quizora 2.0 is a ground-up native Rust + Slint desktop rebuild of the Quizora ecosystem, replacing any WebView/JavaScript frontend with two independent, offline-first native Windows applications sharing a unified Rust core:

1. **Quizora Studio (`quizora-studio.exe`)**
   - Redesigned **A+C Hybrid** Dark & Light desktop UI with hairline pane dividers, compact `48px` toolbar, `Ctrl+K` Command Palette keycap hint, and bundled monochrome SVG iconography.
   - Dashboard, Quiz Library (search, favorites, archive/unarchive, delete confirmation), Templates (`Save as Template` & `Use Template` with `ScrollView`), and Media Library (`PNG`, `JPG`, `WebP`, `GIF`, `MP3`, `WAV`, `OGG`, `MP4`, `WebM` with `ScrollView`).
   - Responsive 3-pane Quiz Editor (dedicated action sub-toolbar so Theme/About stay accessible even at `1280×720 @ 150%` DPI) supporting all 9 question types (Multiple Choice, True/False, Multiple Select, Short Answer, Fill in the Blank, Matching Pairs, Ordering, Poll, Open-ended) plus legacy `image_question` compatibility.
   - Undo/Redo stack, Question Inspector (points, time limit, difficulty, explanation, option randomization), responsive scrollable Quiz Settings & Preview modals (with `is-poll` parity), and `.quizx` export/import.

2. **Quizora Viewer (`quizora-viewer.exe`)**
   - 100% offline classroom presentation player with 16:9 stage and Fullscreen (`F11`) mode.
   - Clean Welcome screen with Recent Quizzes (filename only — no raw Windows paths) and SQLite-persisted Recent Sessions.
   - Responsive Quiz Info screen with tightly wrapped `QBadge` chips, floating `PopupWindow` **Game Mode** dropdown (`Individual`, `Team`, `Self-Paced`), and pinned `Back` / `Start Presentation` footer.
   - Smooth **~60 FPS** linear countdown progress bar synced to remaining time (`Instant` delta timing), deterministic + time-bonus scoring, distinct feedback states (crimson red for incorrect selection, emerald green for correct answer, cobalt accent for polls), explanations, Results summary, highlighted `#1` Leaderboard, and Restart.

3. **`.quizx` Security & SQLite Storage**
   - Raw ZIP Central Directory pre-validation, path/extension allowlist, bounded streaming decompression, SHA-256 checksum verification, schema validation, and deterministic atomic export.
   - Normalized SQLite storage (`PRAGMA journal_mode=WAL`, `PRAGMA foreign_keys=ON`) with versioned migrations and online backup/restore.

---

## Final Release Artifacts (`dist/windows/`)

| Artifact | Size | SHA-256 |
|---|---|---|
| `Quizora-2.0.0-Windows-x64-Setup.exe` | `11,562,911` bytes | `E16D38B77D3DD6BFAA4C0D676DC0E134C3AB51D83133F8E51401B8DE7A0E8A05` |
| `Quizora-2.0.0-Windows-x64-Portable.zip` | `12,674,589` bytes | `407AE0A0D8772B58A1183CB5C056A96469C6F074A113856877BA71EDD2110220` |
| `Quizora-2.0.0-x64/quizora-studio.exe` | `12,640,768` bytes | `E04898978A16C250E9DA2C8AD20758655E16F2532BB8851C6C581F41D063D4D8` |
| `Quizora-2.0.0-x64/quizora-viewer.exe` | `11,398,144` bytes | `FA89FDF3CD953DE4D6F6F3E6B4D641D0058D8390C4DD21B8C561F60801E8FD9F` |

*(Verified RC backup preserved intact in `dist/rc-2.0.0/` with identical SHA-256 hashes.)*

---

## Known Limitations

- **Windows 11 Verification:** Packaging, install, launch, and uninstall tests were executed on Windows 10 Home 22H2 (Build 19045); clean Windows 11 VM testing is pending.
- **DPI Coverage:** Visual QA was performed at **150% DPI** (`144` dpi). **100%** and **125%** scaling remain untested on this host.
- **Code Signing:** Release binaries and installer are unsigned (no Authenticode certificate configured); Windows SmartScreen warnings may appear on untrusted downloads.
- **Accessibility & Media Thumbnails:** Slint 1.9 screen-reader accessibility tree (`accesskit`) has not been audited with NVDA/Narrator; Studio Media Library displays asset metadata rather than inline thumbnails; toast notifications dismiss via `×`.
- **Minor Cosmetic Note:** On `150%` DPI, the floating `Game Mode` dropdown popup slightly overlaps the bottom edge of its trigger box (`~8px`); all options remain fully visible and clickable.

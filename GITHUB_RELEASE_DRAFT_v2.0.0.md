# Quizora Desktop 2.0.0 (Draft — Not Published)

> **Status:** Draft only. Do not publish until final manual approval.

Quizora Desktop 2.0.0 is a native Rust + Slint desktop rebuild of the Quizora ecosystem, delivering two independent, offline-first Windows x64 applications sharing a unified Rust core:

- **Quizora Studio** (`quizora-studio.exe`) — offline quiz authoring, library management, templates, media vault, preview, and `.quizx` import/export.
- **Quizora Viewer** (`quizora-viewer.exe`) — offline 16:9 classroom presentation player with fullscreen mode, smooth ~60 FPS countdown bar, instant answer evaluation, explanations, results summary, leaderboard, and SQLite session history.

Visual baseline: **Direction 4 — A+C Hybrid** (Linear Precision layout & hairline dividers + Quizora Deep-Navy brand identity, with full Dark and Light themes).

---

## Downloads & Checksums

| File | Size | SHA-256 |
|---|---|---|
| `Quizora-2.0.0-Windows-x64-Setup.exe` | `11,562,911` bytes | `E16D38B77D3DD6BFAA4C0D676DC0E134C3AB51D83133F8E51401B8DE7A0E8A05` |
| `Quizora-2.0.0-Windows-x64-Portable.zip` | `12,674,589` bytes | `407AE0A0D8772B58A1183CB5C056A96469C6F074A113856877BA71EDD2110220` |

Verify downloads in PowerShell:

```powershell
Get-FileHash .\Quizora-2.0.0-Windows-x64-Setup.exe -Algorithm SHA256
Get-FileHash .\Quizora-2.0.0-Windows-x64-Portable.zip -Algorithm SHA256
```

---

## Installation Instructions

### Option A — Windows Installer (Recommended)
1. Download `Quizora-2.0.0-Windows-x64-Setup.exe`.
2. Run the installer (per-user install into `%LOCALAPPDATA%\Programs\Quizora2` — **no administrator rights required**).
3. Keep **Associate `.quizx` quiz packages with Quizora Viewer** checked if you want double-click launching.
4. Launch **Quizora Studio** or **Quizora Viewer** from the Start Menu (**Quizora 2.0** folder).
5. To uninstall, use Windows Settings → Apps or the **Uninstall Quizora 2.0** shortcut.

### Option B — Portable ZIP
1. Download and extract `Quizora-2.0.0-Windows-x64-Portable.zip`.
2. Run `quizora-studio.exe` or `quizora-viewer.exe` directly (zero external runtime DLLs required beyond standard Windows system DLLs).

---

## What's Included

- **9+1 Question Types:** Multiple Choice, True/False, Multiple Select, Short Answer, Fill in the Blank, Matching Pairs, Ordering, Poll, Open-ended, plus legacy `image_question` support.
- **Hardened `.quizx` Format:** Central Directory pre-validation, path/extension allowlist, bounded streaming decompression, SHA-256 verification, schema validation, and atomic export.
- **Local SQLite Persistence:** Normalized schema with migrations, WAL mode, foreign keys, and online backup/restore.
- **Bundled Licensing:** Includes `LICENSE-PROPRIETARY` and `THIRD_PARTY_LICENSES.md` (with Slint attribution accessible from the About dialog).

---

## Known Limitations

- **Windows 11:** Verified on Windows 10 Home 22H2 (Build 19045). Clean Windows 11 VM testing has not been performed yet.
- **DPI Scaling:** Visually verified at **150% DPI** (`144` dpi). **100%**, **125%**, and **200%** scaling have not been verified yet.
- **Unsigned Binaries:** Both executables and the installer are unsigned (no Authenticode certificate configured). Windows SmartScreen may show an "Unknown publisher" warning.
- **Accessibility & Media Previews:** Screen-reader accessibility tree (`accesskit`) has not yet been audited with NVDA/Narrator; Media Library shows metadata rather than inline thumbnails; toasts dismiss via `×`.
- **Minor Visual Note:** On `150%` DPI, the floating `Game Mode` dropdown popup slightly overlaps the lower edge of its trigger box (`~8px`); all options remain visible and selectable.
- **Studio `Save As`:** Studio uses SQLite **Save** + **Export .quizx** (no separate `Save As` button).

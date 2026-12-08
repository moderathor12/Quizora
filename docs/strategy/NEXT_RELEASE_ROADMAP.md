# Quizora — Next-Release & Long-Term Roadmap

**Owner:** Agent 00 — Chief Architect (aligned with Agent 01 Product Strategy)  
**Date:** 2026-12-08  
**Core Philosophy:** _"Create. Export. Play."_ — Zero mandatory accounts, zero mandatory cloud infrastructure.

---

## 1. Next Release: v1.0.1 — "Desktop Parity, Security & Classroom Reliability"

**Goal:** Make the existing MVP genuinely work end-to-end between Studio and Windows Desktop Viewer, close all Critical/High security & data-integrity gaps, and fulfill all promised `docs/PRD.md` MVP features.

- **Desktop & `.quizx` Interoperability (`P0-01`–`P0-04`, `P0-06`, `P1-07`):**
  - Align `quizx.rs` to `format: "quizora-quizx"` and `checksum`.
  - Complete Tauri 2 `src/lib.rs`, `capabilities/default.json`, `devUrl: 1420`, native drag-drop, and `tauri-plugin-single-instance`.
  - Fix SQLite `get_session_detail` accuracy/answers and wrap `save_game_session` in transactions.
- **Security & Data Integrity (`P0-03`, `P0-05`, `P1-08`, `P1-09`):**
  - Streaming ZIP-bomb limits before allocation in both TS and Rust; strict path allowlist & magic-byte checks.
  - Fix Studio `.quizx` re-import `mediaAsset.id` collision and cross-quiz question copy media loss.
  - Self-host `Inter` font in Studio (100% offline), add CSV formula-injection escaping.
- **Studio-to-Viewer Product Parity (`P1-01`–`P1-06`, `P1-08`):**
  - Apply all 5 `getQuizTheme` themes in Viewer with WCAG AA contrast (`--color-warning-text`, `textOnPrimary`).
  - Enforce `shuffleAnswers`, `showCorrectAnswer`, `showExplanation`, and `soundEnabled` in Viewer.
  - Implement Fullscreen Presentation Mode (`F11` + Tauri `setFullscreen`) and projector-scaled typography + answer hotkeys (`1–6`, `T/F`, `Enter`).
  - Complete EN/AZ localization across all Viewer screens and Studio Dashboard/Editor.
  - Fix Studio autosave debounce/race and Draft/Ready status lifecycle; expose Self-Paced question navigator.
- **CI & QA Gates (`P0-07`, `P1-10`):**
  - Remove `|| cargo check` and `|| pnpm install` masking; unify version to `1.0.1`; add `lint`, `format:check`, golden `.quizx` Rust/TS tests, and 6-type Playwright E2E to CI.

---

## 2. Near-Term: v1.1 — "Offline School PC Hardening & Teacher Ergonomics"

**Goal:** Ensure zero-friction deployment on locked-down, air-gapped Windows 10/11 school computers and improve daily teacher workflows.

- **Offline Windows Installer (`P2-01`):** Embed WebView2 bootstrapper and support non-admin `currentUser` NSIS install mode.
- **Memory-Efficient Media Playback (`P2-02`):** Replace Base64 IPC with a custom Tauri asset protocol (`quizx-asset://`) for smooth 200 MB video playback on 4 GB RAM school laptops.
- **Resilience & Privacy (`P2-03`, `P2-04`):** Studio workspace backup/restore export, `QuotaExceededError` handling, SQLite `PRAGMA user_version` migrations, Viewer "Clear All History" bulk PII purge, React `ErrorBoundary`, and Studio mobile drawer.
- **Teacher Extras (Scoped for Evaluation):** Printable quiz / answer-key export (HTML/Print-to-PDF) for classrooms without projectors, and Studio PWA Service Worker for offline browser authoring.

---

## 3. Long-Term Roadmap (Post-v1.1 — Requires Separate Product Owner Approval)

| Version  | Initiative                                 | Local-First Guardrail                                                                                                                                                                             |
| :------- | :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **v1.2** | **Teacher-Hosted LAN Classroom Mode**      | Viewer or lightweight local host serves a temporary LAN room over classroom Wi-Fi (QR code / local IP) so students can submit answers from phones/tablets **without internet or cloud accounts**. |
| **v1.3** | **Cross-Platform Desktop (macOS / Linux)** | Expand Tauri 2 build matrix beyond `windows-latest` once Windows installer and `.quizx` parity are battle-tested.                                                                                 |
| **v2.0** | **Optional Cloud Sync & Quizora Library**  | Strictly opt-in encrypted sync or shared `.quizx` repository layered over `QuizRepository`; offline Studio and Viewer remain 100% functional without an account (`ADR-009`).                      |

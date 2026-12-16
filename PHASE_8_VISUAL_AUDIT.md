# Quizora 2.0 — Phase 8 Visual & UX Audit

**Date:** 2026-12-16  
**Scope:** `quizora-design-system`, `quizora-ui`, `apps/quizora-studio`, `apps/quizora-viewer`.

---

## 1. Design System & Token Findings

| Area | Finding | Planned Fix |
|---|---|---|
| **Light Mode Contrast** | `Theme.text-on-accent` is `#0F1115` in both dark and light modes, yielding low contrast against `#4F63E7` in Light mode. | Set `Theme.text-on-accent: dark-mode ? #0F1115 : #FFFFFF`. |
| **Hardcoded Colors** | `QAnswerOptionButton` uses `#1B3B2B` / `#3D1F24`; `QButton` uses `#EC9196`; dialogs use `#00000088`. | Add `Theme.success-bg`, `Theme.error-bg`, `Theme.warning-bg`, `Theme.danger-hover`, and `Theme.scrim` to `tokens.slint` for both themes. |
| **Pressed States** | `QButton`, `QIconButton`, and `QAnswerOptionButton` have hover states but no pressed (`ta.pressed`) feedback. | Add subtle pressed background/border feedback. |
| **Reduced Motion** | No `reduced-motion` toggle or property in `Theme`. | Add `in-out property <bool> reduced-motion: false` to `Theme` and gate transition durations on it. |

## 2. Quizora Studio Findings

1. **Missing `ScrollView` on Lists:** Dashboard recent quizzes, Quiz Library, Editor question explorer, Editor options/pairs/ordering area, Templates, and Media Library lack `ScrollView`, causing clipping when lists grow (e.g., 50-question quizzes).
2. **Destructive Actions Lack Confirmation:** `Delete` in Quiz Library and Media Library deletes immediately instead of using `QConfirmDialog`.
3. **Keyboard Shortcuts:** `Ctrl+S` (Save), `Ctrl+Z` (Undo), `Ctrl+Y` (Redo), `Ctrl+K` (Command Palette), `F5` (Preview), and `Esc` (close active modal) are not bound in `StudioWindow`.
4. **Toast Auto-Dismiss:** `QToast` remains on screen until manually dismissed.

## 3. Quizora Viewer Findings

1. **Scroll Safety on 720p / 16:9 Projectors:** `play-options`, `recent-files`, `recent-sessions`, and `leaderboard` need `ScrollView` so 6–8 option questions never clip on 1280×720 displays.
2. **Keyboard Navigation:** `F11` (Fullscreen), `1`–`8` (Select option), `Enter` (Next Question / Submit), and `Esc` (Exit Fullscreen / Close About) should work seamlessly for classroom presenters.
3. **Toast Auto-Dismiss:** Same 4-second auto-dismiss behavior as Studio.

## 4. Accessibility & Platform Notes (Slint 1.9 on Windows 10/11)

- Slint 1.9 (`backend-winit` + `renderer-femtovg` / `renderer-software` fallback) supports keyboard `FocusScope`, high-DPI scaling, and Windows native file dialogs (`rfd`).
- **Known Slint Limitation:** Built-in screen-reader accessibility tree support (`accesskit`) in Slint depends on platform backend support and has not been audited with NVDA/Narrator in this phase; documented as a known limitation in `PHASE_8_QA_REPORT.md`.

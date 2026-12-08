# Quizora UI/UX & Experience Design Audit

**Auditor:** Agent 02 — UI/UX & Experience Design  
**Scope:** `docs/DESIGN-SYSTEM.md`, `packages/ui`, `packages/shared-types/src/themes.ts`, `apps/studio/src`, `apps/viewer/src`  
**Date:** 2026-12-08

---

## Executive Summary

Quizora has a clean, promising foundation: a crisp `QuizoraLogo` mark, a well-structured token file in Studio (`apps/studio/src/styles/tokens.css`), 5 data-driven quiz themes in `@quizora/shared-types`, and focused authoring/gameplay flows. However, **Studio and Viewer have diverged** in tokens, iconography, and theme support, and several **accessibility, contrast, mobile responsiveness, and classroom projector readability** gaps reduce usability in real-world teaching environments.

Key takeaways:

1. **Viewer does not apply quiz themes (`quiz.settings.theme`)**, breaking parity with Studio Preview and `docs/DESIGN-SYSTEM.md`.
2. **Design tokens are duplicated and out of sync** between Studio and Viewer, and `@quizora/ui` still hardcodes hex colors.
3. **WCAG AA contrast failures** occur in warning banners, draft badges, and light text on dark/green theme primary colors (`midnight`, `neon`, `classroom`).
4. **Classroom projector readability** in Viewer Gameplay is constrained by a narrow `720px` container and small `16px–21px` typography without a presentation/fullscreen mode or answer hotkeys.
5. **Accessibility & keyboard navigation** suffer from nested interactive elements (`div[role="button"]` wrapping `<button>`), `window.confirm`/`alert` dialogs, missing `Escape`/focus-trap in modals, and `display: none` on Studio's mobile sidebar (`<= 768px`) with no fallback navigation.

---

## Detailed Findings

### 1. Viewer Ignores Data-Driven Quiz Themes (`quiz.settings.theme`)

- **Severity:** Critical
- **Evidence:**
  - `docs/DESIGN-SYSTEM.md` (lines 22–25): _"Studio Preview and Viewer share 5 built-in themes defined in `@quizora/shared-types`: `classic_blue`, `midnight`, `minimal_light`, `neon`, and `classroom`."_
  - `packages/shared-types/src/themes.ts`: defines `QUIZ_THEMES` and `getQuizTheme`.
  - `apps/studio/src/components/editor/QuizSettingsPanel.tsx` & `apps/studio/src/components/editor/QuizPreviewModal.tsx` (line 31): Studio lets authors select a theme and previews it via `getQuizTheme(quiz.settings.theme?.id)`.
  - `apps/viewer/src`: zero references to `getQuizTheme` or `quiz.settings.theme` across all files.
- **Description:** When a teacher exports a `.quizx` package with `midnight`, `neon`, `minimal_light`, or `classroom` selected, Quizora Viewer ignores `quiz.settings.theme` and always renders the static light `:root` palette from `apps/viewer/src/styles/tokens.css`.
- **Impact:** Breaks the core promise of WYSIWYG authoring between Studio Preview and Viewer; teachers choosing `midnight` or `neon` for dim classrooms get a bright white screen during live play.
- **Recommended Solution:** Create a lightweight theme-application helper (e.g., in `@quizora/ui` or Viewer's `App.tsx`) that maps `getQuizTheme(pkg.quiz.settings.theme?.id).tokens` onto CSS custom properties (`--color-primary`, `--color-primary-hover`, `--color-background`, `--color-surface`, `--color-text-primary`, `--color-text-secondary`, `--color-border`, etc.) on the Viewer root container while a quiz is loaded, resetting to `classic_blue` on `HomeScreen`.
- **Dependencies:** Contrast-safe `--color-text-on-primary` token per theme (see Finding #3).
- **Validation Approach:** Load a `.quizx` package for each of the 5 themes in Viewer and verify `QuizPreviewPanel`, `ModeSelectionScreen`, `GameplayScreen`, `LeaderboardScreen`, and `ResultsScreen` reflect the theme tokens and match Studio `QuizPreviewModal`.

---

### 2. Design Token Drift & Hardcoded Colors Across Packages

- **Severity:** High
- **Evidence:**
  - `apps/studio/src/styles/tokens.css` vs. `apps/viewer/src/styles/tokens.css`:
    - `--color-primary-subtle`: `#eff4ff` (Studio) vs. `#eef3ff` (Viewer)
    - `--color-success-bg`: `#f0fdf4` (Studio) vs. `#dcfce7` (Viewer)
    - `--color-warning-bg` / `--color-warning-border`: `#fffbeb` / `#fde68a` (Studio) vs. `#fff7ed` / `#fed7aa` (Viewer)
    - `--color-error-bg`: `#fef2f2` (Studio) vs. `#fee2e2` (Viewer)
    - `--radius-sm/md/lg/xl`: `4/8/12/16px` (Studio) vs. `6/10/14/18px` (Viewer)
    - Viewer lacks `--font-size-*`, `--line-height-*`, `--font-weight-*`, `--z-*`, `--transition-*`, `--shadow-focus`, and `--color-border-focus`.
  - `packages/ui/src/QuizoraLogo.tsx` (lines 21–23, 44, 52): hardcodes `#F8FAFC`, `#0F172A`, `#94A3B8`, `#64748B`, `#3B82F6`, `#2459D6`, `#FFFFFF`, `#60A5FA` instead of CSS custom properties.
  - `apps/studio/src/components/layout/Sidebar.module.css` (lines 16–49): retains unused `.logoMark`, `.logoText`, `.logoName`, `.logoTagline` classes.
- **Description:** Studio and Viewer maintain separate `tokens.css` files that have drifted in color, radius, shadow, and typography scales, while `QuizoraLogo` bypasses CSS tokens entirely.
- **Impact:** Subtle visual inconsistencies between Studio and Viewer (different card roundness, shadow depth, status badge tints) and duplicated maintenance overhead.
- **Recommended Solution:** Move the canonical `tokens.css` into `@quizora/ui` (`packages/ui/src/tokens.css`), import it in both Studio and Viewer `global.css`, update `QuizoraLogo` to reference CSS variables with fallbacks (like `ConfirmDialog` does), and remove dead `.logo*` classes in `Sidebar.module.css`.
- **Dependencies:** Build/export CSS from `packages/ui` (or import `@quizora/ui/tokens.css` via Vite).
- **Validation Approach:** Visual diff of Studio and Viewer cards/buttons/badges; grep for raw hex values in `packages/ui/src` and app CSS modules.

---

### 3. WCAG AA Color Contrast Failures

- **Severity:** High
- **Evidence:**
  - `apps/studio/src/components/quiz/QuizCard.module.css` (lines 91–95): `.statusDraft` uses `color: var(--color-warning)` (`#f59e0b`) on `background: var(--color-warning-bg)` (`#fffbeb`) -> **~2.1:1** contrast ratio (fails WCAG AA 4.5:1).
  - `apps/studio/src/components/editor/QuestionEditor.tsx` (lines 59–64) & `apps/studio/src/components/quiz/ImportPreviewModal.tsx` (line 94): inline warning banners use `color: var(--color-warning)` on `var(--color-warning-bg)` -> **~2.1:1**. (Note: Viewer's `tokens.css` defines `--color-warning-text: #92400e`, which passes at **~7.0:1**, but Studio lacks this token.)
  - `apps/studio/src/components/editor/QuizPreviewModal.tsx` (lines 169–170): `PREVIEW MODE` badge uses `background: theme.tokens.primary, color: '#FFFFFF'`.
  - `packages/shared-types/src/themes.ts`:
    - `midnight` `primary: '#60A5FA'` with `#FFFFFF` text -> **~2.54:1** (fails AA).
    - `neon` `primary: '#38BDF8'` with `#FFFFFF` text -> **~2.16:1** (fails AA).
    - `classroom` `primary: '#16A34A'` with `#FFFFFF` text -> **~3.30:1** (fails AA for normal text).
- **Description:** Warning text in Studio and white text on primary-colored buttons/badges in `midnight`, `neon`, and `classroom` themes fall well below the 4.5:1 WCAG AA threshold.
- **Impact:** Low-vision users and students viewing a washed-out classroom projector cannot reliably read draft badges, validation warnings, or primary action buttons.
- **Recommended Solution:**
  1. Add `--color-warning-text: #92400e` (and `--color-success-text: #166534`, `--color-error-text: #991b1b`) to canonical `tokens.css` and use them for text on light semantic backgrounds.
  2. Add `textOnPrimary` to `QuizThemeDefinition['tokens']` in `packages/shared-types/src/themes.ts` (e.g., `#0F172A` for `midnight` and `neon`, `#FFFFFF` for darkened `classroom` `#15803D` or `#166534`), and bind `--color-text-on-primary` to it.
- **Dependencies:** `@quizora/shared-types` theme definition update if `textOnPrimary` is added.
- **Validation Approach:** Automated contrast check (axe-core / Lighthouse / WebAIM contrast formula) confirming >= 4.5:1 for all normal text and >= 3:1 for large UI text across all 5 themes.

---

### 4. Classroom Projector Readability & Presentation Ergonomics (Viewer)

- **Severity:** High
- **Evidence:**
  - `apps/viewer/src/screens/GameplayScreen.module.css` (lines 114, 127–138, 196–205): `.content` is capped at `max-width: 720px`, `.questionText` is `1.35rem` (~21.6px), `.optionBtn` is `1rem` (16px), and `.timerLabel` is `1.5rem` (24px).
  - `apps/viewer/src/screens/LeaderboardScreen.module.css` (line 15): `.card` is capped at `max-width: 480px`.
  - `apps/viewer/src/screens/GameplayScreen.tsx` (lines 74–83): only `Escape` (pause) is bound globally; no keyboard shortcuts for answering (`1–6` / `A–F` for MC/MS, `T`/`F` for True/False) or advancing (`Enter`/`Space` when revealed, beyond `autoFocus` on `nextBtn`).
- **Description:** Viewer's gameplay layout is sized like a desktop form rather than a classroom presentation surface. On a 1080p/4K projector viewed from several meters away, 16px answer options and a 720px column waste screen real estate and reduce legibility.
- **Impact:** Students in the back of a classroom struggle to read questions and answer choices; teachers using a keyboard or presenter clicker cannot advance or select options quickly.
- **Recommended Solution:**
  1. Scale `GameplayScreen` and `LeaderboardScreen` fluidly using `clamp()` (e.g., `.content { max-width: min(960px, 92vw); }`, `.questionText { font-size: clamp(1.35rem, 2.4vw, 2.25rem); }`, `.optionBtn { font-size: clamp(1rem, 1.4vw, 1.35rem); padding: clamp(1rem, 1.8vw, 1.5rem); }`).
  2. Add an optional **Projector / Fullscreen** toggle in Viewer's top bar (`document.documentElement.requestFullscreen()`) with a subtle high-visibility option prefix (`A`, `B`, `C`, `D`) on MC/MS options.
  3. Add non-intrusive keyboard shortcuts (`1–6` to select/toggle options, `T`/`F` for True/False, `Enter` to submit/advance when not typing in `FIBInput`).
- **Dependencies:** None (purely Viewer UI + CSS).
- **Validation Approach:** Test Viewer at `1920x1080` and `1280x720` from 3m+ viewing distance and verify full keyboard-only quiz completion.

---

### 5. Studio Mobile Navigation Dead-End (`<= 768px`)

- **Severity:** High
- **Evidence:**
  - `apps/studio/src/components/layout/AppLayout.module.css` (lines 33–37):
    ```css
    @media (max-width: 768px) {
      .sidebar {
        display: none;
      }
    }
    ```
  - `apps/studio/src/components/layout/AppLayout.tsx`: renders only `<aside className={styles.sidebar}>` and `<main>`; no mobile top bar, hamburger toggle, drawer, or bottom navigation exists.
- **Description:** On viewports `<= 768px` (tablets in portrait, phones, or split-screen browser windows), the sidebar disappears completely, leaving users with no way to navigate between Dashboard, My Quizzes, Question Library, Media Library, and Settings.
- **Impact:** Complete navigation lockout on narrow screens.
- **Recommended Solution:** Add a compact mobile header bar (visible only at `@media (max-width: 768px)`) containing `QuizoraLogo` (`compact` or `size={28}`) and a menu toggle button that opens `Sidebar` as an accessible slide-over drawer (with backdrop click and `Escape` to close).
- **Dependencies:** None.
- **Validation Approach:** Resize Studio to `375x812` and `768x1024` in browser DevTools; verify drawer opens, navigates, and closes cleanly with keyboard and pointer.

---

### 6. Inaccessible Modals & Native `window.confirm` / `alert` Usage

- **Severity:** High
- **Evidence:**
  - `packages/ui/src/ConfirmDialog.tsx`: lacks `Escape` key handling, focus trap, initial focus on open, focus restoration on close, and `aria-describedby` for the message `<p>`.
  - `apps/studio/src/components/editor/QuizSettingsPanel.tsx` & `QuizPreviewModal.tsx` & `apps/studio/src/components/quiz/ImportPreviewModal.tsx`: none handle `Escape` to close or trap focus; `ImportPreviewModal.tsx` close button (`X`, line 55) also lacks `aria-label="Close"`.
  - Native blocking dialogs used instead of `ConfirmDialog` / inline toast:
    - `apps/studio/src/components/quiz/QuizCard.tsx` (lines 50, 71): `window.confirm(...)` and `alert(...)`
    - `apps/studio/src/pages/MediaLibraryPage.tsx` (line 38): `window.confirm(...)`
    - `apps/studio/src/pages/MyQuizzesPage.tsx` (line 59): `alert(...)`
    - `apps/studio/src/components/editor/QuestionEditor.tsx` (line 42): `window.confirm(...)`
    - `apps/viewer/src/screens/SessionHistoryScreen.tsx` (line 26): `confirm(...)`
- **Description:** Even though `@quizora/ui` exports `ConfirmDialog`, most destructive actions still call `window.confirm` or `alert`, and custom dialogs lack standard keyboard/focus management.
- **Impact:** Native browser dialogs break brand polish, cannot be styled or localized consistently, and custom modals fail WCAG 2.1 SC 2.1.2 / 2.4.3 / ARIA Authoring Practices for `role="dialog"`.
- **Recommended Solution:** Enhance `ConfirmDialog` (and a shared modal hook/wrapper) with `Escape` handling, focus trapping, `aria-describedby`, and focus restoration; replace all `window.confirm` calls with `ConfirmDialog` and replace `alert()` error calls with an accessible `role="alert"` banner or toast.
- **Dependencies:** `@quizora/ui` `ConfirmDialog` update.
- **Validation Approach:** Keyboard-only test (Tab/Shift+Tab stays inside dialog, Escape closes and returns focus to trigger button); screen reader announcement test.

---

### 7. Invalid Nested Interactive Elements, Missing ARIA Semantics, & Small Hit Targets

- **Severity:** Medium
- **Evidence:**
  - `apps/studio/src/components/quiz/QuizCard.tsx` (lines 79–107): `<div role="button" tabIndex={0}>` wraps `<button className={styles.menuButton}>`; `onKeyDown` only checks `e.key === 'Enter'` (missing `' '`).
  - `apps/studio/src/components/editor/EditorLayout.tsx` (lines 287–338, 345, 397–405):
    - `<div role="button" tabIndex={0} aria-selected={...}>` wraps three `<button>`s (Move up/down, Duplicate); `aria-selected` is invalid on `role="button"`.
    - `miniActionBtn` has `padding: 2` around a `12px` icon (~`16x16px` target, below WCAG 2.2 SC 2.5.8 24x24px minimum).
    - Line 345 renders `<main className={styles.mainArea}>` inside `AppLayout.tsx`'s `<main className={styles.main}>` (nested `<main>` landmarks).
  - `apps/viewer/src/screens/HomeScreen.tsx` (lines 65–87): `<div className={styles.dropZone} role="button" tabIndex={0}>` wraps `<button className={styles.openBtn}>` and only handles `Enter`.
  - `apps/viewer/src/screens/SessionHistoryScreen.tsx` (lines 58–89): `<div className={styles.sessionHeader} onClick={...}>` has no `role`, `tabIndex`, `aria-expanded`, or keyboard handler, and wraps action `<button>`s.
  - `apps/viewer/src/screens/GameplayScreen.tsx`:
    - `MSInput` (lines 287–296) uses plain `<button>` with emoji `☑`/`☐` without `aria-pressed` or `role="checkbox"`/`aria-checked`.
    - `timerBarTrack` (lines 123–128) has no `role="progressbar"` or `aria-valuenow`.
    - `feedbackBanner` (lines 170–182) lacks `aria-live="polite"`.
- **Description:** Multiple list/card patterns nest `<button>` elements inside clickable `<div>`s with `role="button"`, use invalid ARIA attributes, or omit keyboard/screen-reader state.
- **Impact:** Screen readers announce invalid nested controls or omit state changes (e.g., expanded session, selected checkbox, answer feedback); keyboard users cannot activate `Space` on `role="button"` divs or reach `SessionHistoryScreen` accordions.
- **Recommended Solution:**
  1. Replace `div[role="button"]` wrappers with a semantic card/row structure using a primary `<button>` or `<Link>` for the title/card action (stretched via CSS `::after` or sibling layout) so secondary action buttons are siblings, not descendants.
  2. Change `EditorLayout.tsx` `<main className={styles.mainArea}>` to `<section aria-label="Question editor">` so there is only one `<main>` landmark.
  3. Increase `miniActionBtn` hit area to at least `24x24px` (`padding: 6px`).
  4. Add `aria-pressed` to `MSInput` option buttons, `aria-live="polite"` to `feedbackBanner`, `role="progressbar"` to `timerBarTrack`, and proper `<button aria-expanded={isExpanded}>` to `SessionHistoryScreen` headers.
- **Dependencies:** None.
- **Validation Approach:** Run axe-core / eslint-plugin-jsx-a11y and perform full keyboard Tab/Enter/Space + NVDA/Narrator walkthrough.

---

### 8. Studio vs. Viewer Visual & Iconography Inconsistency + `user-select: none`

- **Severity:** Medium
- **Evidence:**
  - Studio uses `lucide-react` vector icons consistently (`Sidebar.tsx`, `EditorLayout.tsx`, `QuizCard.tsx`, `QuestionLibraryPage.tsx`, `MediaLibraryPage.tsx`).
  - Viewer uses system emojis (`📦`, `📋`, `👤`, `👥`, `📖`, `🏆`, `🥇`, `🥈`, `🥉`, `🎉`, `📥`, `🗑`, `✅`, `❌`, `⏰`) across `HomeScreen.tsx`, `ModeSelectionScreen.tsx`, `QuizPreviewPanel.tsx`, `GameplayScreen.tsx`, `LeaderboardScreen.tsx`, `ResultsScreen.tsx`, and `SessionHistoryScreen.tsx`.
  - `apps/viewer/src/styles/global.css` (lines 14, 28–31): sets `user-select: none` on `body` and only re-enables `user-select: text` on `input, select` (omitting `textarea` and preventing users/teachers from copying question text or results).
- **Description:** Studio looks like a modern productivity app with crisp Lucide stroke icons, whereas Viewer relies on OS-dependent emojis that render inconsistently across Windows, macOS, and Linux and clash with the minimalist `QuizoraLogo`.
- **Impact:** Diluted brand cohesion between Studio and Viewer; `user-select: none` hinders accessibility and copying text in Viewer.
- **Recommended Solution:**
  1. Adopt `lucide-react` in Viewer for UI chrome icons (file drop, history, export CSV, delete, pause/resume, back, check/x) while keeping celebratory medals/trophies optional or SVG-based.
  2. Remove `user-select: none` from `body` in `apps/viewer/src/styles/global.css` (apply it only to button/drag controls if needed).
- **Dependencies:** Add `lucide-react` to `apps/viewer/package.json` if not already present.
- **Validation Approach:** Side-by-side visual comparison of Studio `QuizPreviewModal` and Viewer `HomeScreen`/`GameplayScreen`.

---

### 9. Confusing Authoring & Gameplay Workflows

- **Severity:** Medium
- **Evidence:**
  - `apps/studio/src/pages/MyQuizzesPage.tsx` (lines 25, 222–241): toggling `viewMode` to `'list'` changes the container to `flexDirection: 'column'`, but still renders the full `QuizCard` with its `100px` gradient cover banner (`QuizCard.module.css` line 21), making "List view" a wide stack of tall cards.
  - `apps/studio/src/pages/QuestionLibraryPage.tsx` (lines 59–74): clicking "Copy to quiz" immediately executes `navigate('/quizzes/${updatedQuiz.id}/edit')`, pulling the user out of the library after a single question copy.
  - `apps/studio/src/components/editor/EditorLayout.tsx` (lines 93–108): `Ctrl+Z`/`Ctrl+Y` shortcuts bail out when focus is inside `INPUT` or `TEXTAREA`, while the header Undo/Redo buttons remain active—creating a mismatch between keyboard and mouse undo.
  - `apps/viewer/src/screens/HomeScreen.tsx` (lines 48–53): has a `localeBtn` (`EN`/`AZ`) toggling `useViewerStore().locale`, yet Viewer screens (`HomeScreen`, `ModeSelectionScreen`, `GameplayScreen`, `ResultsScreen`, `SessionHistoryScreen`) render hardcoded English strings.
- **Description:** Several workflows have rough edges: List view isn't compact, Question Library forces navigation on every copy, and Viewer's language toggle does not translate UI copy.
- **Impact:** Friction when teachers assemble quizzes from existing questions or manage large quiz collections; misleading `AZ` toggle in Viewer.
- **Recommended Solution:**
  1. Render a compact horizontal row variant in `QuizCard` when `viewMode === 'list'`.
  2. In `QuestionLibraryPage`, show a non-blocking confirmation ("Added to [Quiz Name]" with an optional "Open quiz →" link) instead of immediately navigating away.
  3. Wire Viewer UI strings to `getTranslations(locale)` from `@quizora/shared-types` (adding missing Viewer keys if needed) so the `EN`/`AZ` toggle works end-to-end.
- **Dependencies:** `@quizora/shared-types` i18n dictionary for Viewer strings.
- **Validation Approach:** Manual UX walkthrough of List View, Question Library multi-copy, and Viewer `EN`/`AZ` switching.

---

### 10. Responsive Overflow in Results Table & Inline Style Proliferation

- **Severity:** Low
- **Evidence:**
  - `apps/viewer/src/screens/ResultsScreen.module.css` (lines 140–147): `.tableHeader` and `.tableRow` use `grid-template-columns: 2rem 1fr repeat(auto-fill, minmax(60px, 1fr))` without `min-width` on the inner grid rows or a matching column count (`sorted.length`), which can cause column misalignment or cramped `1fr` question text on mobile when there are 4+ participants.
  - `apps/studio/src/pages/MyQuizzesPage.tsx`, `QuestionLibraryPage.tsx`, `MediaLibraryPage.tsx`, `SettingsPage.tsx`, `QuizSettingsPanel.tsx`, `ImportPreviewModal.tsx`, `QuizPreviewModal.tsx`: heavy use of inline `style={{...}}` objects instead of CSS Modules, preventing `:hover`/`:focus-visible` states and responsive media queries.
- **Description:** The results breakdown grid can misalign on multi-player sessions, and inline styles across several Studio pages prevent clean hover/focus/responsive styling.
- **Impact:** Degraded readability on mobile/tablet result summaries and inconsistent interactive states across Studio pages.
- **Recommended Solution:** Use a semantic `<table>` inside `.breakdownTable` (`overflow-x: auto`) in `ResultsScreen` for guaranteed header/cell alignment, and gradually extract inline page styles into CSS Modules using shared tokens.
- **Dependencies:** None.
- **Validation Approach:** Test `ResultsScreen` with 8 participants at `375px` and `1280px` widths.

---

## Unified Brand Experience & Practical Improvement Roadmap

Without rebuilding existing screens, Quizora can achieve a cohesive, classroom-ready experience in three practical phases:

1. **Phase 1 — Shared Tokens & Theme Parity (High ROI, Low Risk)**
   - Consolidate `tokens.css` into `@quizora/ui` (including `--color-warning-text`, `--color-text-on-primary`, and unified `--radius-*` / `--shadow-*` scales).
   - Update `QuizoraLogo` to use CSS variables and fix contrast in `QUIZ_THEMES` (`midnight`, `neon`, `classroom`).
   - Apply `getQuizTheme(pkg.quiz.settings.theme?.id)` in Viewer's `App.tsx` so Studio Preview and Viewer look identical.

2. **Phase 2 — Accessibility & Mobile/Projector Ergonomics**
   - Add `Escape` + focus trap + `aria-describedby` to `ConfirmDialog` and Studio modals; replace `window.confirm`/`alert` with `ConfirmDialog` and accessible alerts.
   - Fix nested `role="button"` patterns (`QuizCard`, `EditorLayout`, `HomeScreen`, `SessionHistoryScreen`) and nested `<main>` in `EditorLayout`.
   - Add Studio mobile drawer navigation at `<= 768px`.
   - Scale Viewer `GameplayScreen` typography/layout with `clamp()` for projector readability and add `1–6` / `T`/`F` / `Enter` gameplay hotkeys.

3. **Phase 3 — Polish & Workflow Consistency**
   - Replace Viewer emojis with `lucide-react` icons, remove `user-select: none` on `body`, wire Viewer's `EN`/`AZ` toggle to `@quizora/shared-types` i18n, and refine `MyQuizzesPage` list view & `QuestionLibraryPage` stay-in-library copy flow.

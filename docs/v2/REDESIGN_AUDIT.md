# Quizora Desktop 2.0 — UI/UX Redesign Audit Report

**Date:** 2026-12-21  
**Scope:** `quizora-design-system`, `quizora-ui`, `apps/quizora-studio`, `apps/quizora-viewer`, `assets/icons`

## 1. Visual & Functional Defects Identified (Screenshots + Code Audit)

1. **Missing / Broken Icons (Priority Defect):**
   - Sidebar navigation uses unsupported Unicode glyphs (`◈`, `▤`, `✎`, `◫`, `▣`) which render as empty rectangle boxes (`▯`) on Windows.
   - Action controls use Unicode symbols (`↶`, `↷`, `⌕`, `★`, `☆`, `↔`, `▾`, `▴`, `↑`, `↓`, `×`) that risk inconsistent rendering across Windows fonts.
   - **Fix:** Bundle crisp, stroke-based monochrome **local SVG icons** in `assets/icons/ui/` and embed them directly with Slint `@image-url(...)` + `colorize:` tinting so they render identically on every clean Windows 10/11 machine.

2. **Color Identity Mismatch:**
   - Current palette uses lavender/charcoal (`#111315`, `#8B9CFB`, `#79C8D8`), not the official Quizora website identity.
   - **Fix:** Update `Theme` in `crates/quizora-design-system/ui/tokens.slint` to:
     - Main background: `#080D19`
     - Secondary background: `#0D1424`
     - Elevated surface: `#131C2E`
     - Pure black: `#000000`
     - Primary text: `#FFFFFF`
     - Secondary text: `#AAB4C5`
     - Muted text: `#778399`
     - Borders: `#263247`
     - Primary action: `#FFFFFF` (text `#080D19`)
     - Restrained blue accent: `#2563EB`
   - Complete, balanced Light theme (`#FFFFFF` / `#F8FAFC` / `#F1F5F9`, `#0F172A` text, `#E2E8F0` borders, `#0F172A` primary action, `#2563EB` blue accent).

3. **Quizora Studio Dashboard Defects:**
   - Excessive empty space and oversized horizontal "Create a New Quiz" panel.
   - Duplicate "Import .quizx" button (inside dashboard card and pinned in sidebar).
   - Grammar bug: `"1 questions • Draft"` (should pluralize `"1 question"` vs `"N questions"`).
   - Recent quiz row looks overly sparse; add clean metadata alignment and subtle action layout.
   - Missing section header/subtitle rhythm and workspace summary metrics (using real DB counts only).

4. **Quizora Viewer Welcome Screen Defects:**
   - Oversized empty left panel dominating the screen.
   - Right column (`Recent .quizx Files` / `Recent Sessions`) lacks `alignment: start`, causing massive vertical gaps between headings and cards.
   - Exposes raw absolute Windows file paths (`C:\Users\gulnar\...`).
   - Duplicate `minimal-valid.quizx` entries (relative vs absolute path).
   - Recent Sessions empty state lacks proper visual framing ("No presentations yet" / "Your completed quiz sessions will appear here.").
   - **Fix:** Deduplicate/canonicalize recent files, display clean filename/short label (no full filesystem paths), fix layout alignment, and design a focused, projector-friendly "Ready to present?" welcome screen.

5. **Component Polish & Consistency:**
   - `QLogoMark` should use the crisp black/white/navy Q identity consistently across both apps.
   - `QButton`, `QNavItem`, `QCard`, `QToolbar`, `QToast`, `QConfirmDialog`, `QAboutDialog`, `QCommandPalette`, and `QAnswerOptionButton` should all share exact 4px-grid geometry, hover/pressed feedback, and SVG icons.
   - All existing Rust logic, SQLite schema, `.quizx` format, scoring, timers, and tests remain untouched and preserved.

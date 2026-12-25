# Quizora Desktop 2.0 — UI/UX Redesign Master Plan (Phases 1–4)

**Status:** Awaiting Design Direction Approval (**zero code modified in this phase**)  
**Date:** 2026-12-25  
**Scope:** Full discovery, screen-by-screen audit, 3 distinct design concepts, recommendation, and complete design system specification for **Quizora Studio** and **Quizora Viewer**.

---

## PHASE 1 — Full Project Discovery

### 1.1 Architecture & Rendering Stack
- **Monorepo:** Rust Cargo Workspace (`edition = "2021"`, `resolver = "2"`, `version = "2.0.0"`, `LicenseRef-Proprietary`).
- **Two Independent Desktop Binaries:**
  - `apps/quizora-studio` — Offline quiz authoring workspace (`1553` lines in `studio.slint`).
  - `apps/quizora-viewer` — Offline classroom quiz presenter (`831` lines in `viewer.slint`).
- **12 Shared Crates:** `quizora-common`, `quizora-schema`, `quizora-quiz-engine`, `quizora-quizx`, `quizora-media`, `quizora-storage`, `quizora-settings`, `quizora-import-export`, `quizora-presentation`, `quizora-core`, `quizora-design-system`, `quizora-ui`.
- **UI Framework:** `slint = "1.9"` (`slint-build = "1.9"`) with `features = ["compat-1-2", "backend-winit", "renderer-femtovg", "renderer-software"]`. **Zero JavaScript, TypeScript, Electron, or WebView.**
- **Persistence & Packaging:** `rusqlite = "0.32"` (bundled + backup), `zip = "2.2"` (`.quizx` archive with SHA-256 integrity), `rfd = "0.15"` (native OS file dialogs).
- **Release Profile:** `lto = true`, `codegen-units = 1`, `opt-level = "s"`, `panic = "abort"`, `strip = true`.

### 1.2 Target Users & Primary Workflows
- **Quizora Studio (Teachers / Quiz Creators):** Create → Add/Edit 9 question types → Attach media → Configure scoring/settings → Preview → Save to SQLite → Export `.quizx` → Organize Library / Templates / Media Vault.
- **Quizora Viewer (Classroom Presenters / Teachers):** Open `.quizx` → Review Quiz Info / choose Game Mode → Present on 16:9 displays/projectors (Fullscreen) → Live countdown + answer evaluation + explanations → Results & Leaderboard → SQLite session history.

### 1.3 Existing Screens & Components
- **Studio (`apps/quizora-studio/ui/studio.slint`):** Top `QToolbar`, left navigation sidebar (`WORKSPACE`: Dashboard, Quiz Library, Quiz Editor; `ASSETS`: Templates, Media Library), Editor action sub-toolbar, 3-pane Quiz Editor (Question Explorer, Center Canvas, Right Inspector), Quiz Settings modal, Quiz Preview modal, Command Palette, Delete Quiz/Media confirmation dialogs, About dialog, Toast notification.
- **Viewer (`apps/quizora-viewer/ui/viewer.slint`):** Minimal `QToolbar` (`Offline Ready`, `Home`, `Fullscreen`, Theme, About), Welcome Hero + Recent Quizzes/Sessions, Quiz Info card (`ScrollView` + pinned footer), 16:9 Presentation Stage (all 9 question types + smooth 60 FPS countdown bar), Results & Leaderboard, About dialog, Toast notification.
- **Shared UI Library (`crates/quizora-ui/ui/`):**
  - `inputs.slint`: `QButton`, `QIconButton`, `QTextField`, `QTextArea`, `QSearchInput`, `QToggle`, `QDropdown` (`PopupWindow`).
  - `surfaces.slint`: `QBadge`, `QCard`, `QDivider`, `QProgressBar`, `QInspectorSection`, `QListRow`, `QEmptyState`.
  - `navigation.slint`: `QNavItem`, `QTabItem`, `QToolbar`, `QCommandPalette`.
  - `overlays.slint`: `QConfirmDialog`, `QAboutDialog`, `QToast`.
  - `quiz_components.slint`: `QLogoMark`, `QTimerPill`, `QAnswerOptionButton`.

### 1.4 Existing Design Assets
- **Fonts:** **None bundled.** Falls back to Windows system font (`Segoe UI`).
- **Branding:** `assets/icons/quizora.ico` (embedded in release builds via `windres`).
- **Icons:** 24 crisp monochrome SVGs in `assets/icons/ui/`:
  `chevron-down`, `chevron-up`, `close`, `dashboard`, `download`, `editor`, `file`, `fullscreen`, `history`, `info`, `library`, `media`, `moon`, `play`, `plus`, `redo`, `search`, `settings`, `star`, `sun`, `templates`, `trash`, `undo`, `upload`.

### 1.5 Technical Limitations of Slint 1.9 (`femtovg` / `software`)
- **Supported:** `drop-shadow-*`, `PopupWindow`, `FocusScope`, `animate` (color/length/opacity/easing), `@image-url` SVGs with `colorize:`, bundled `.ttf`/`.otf` fonts, `ScrollView`, `clip`.
- **Not Supported:** CSS `backdrop-filter: blur()`, CSS Grid / auto-wrapping flexbox, per-edge borders (`border-bottom-width` only — requires `1px` `Rectangle` dividers), native OS tooltips (must be built custom), automatic OS `prefers-reduced-motion` detection without a Rust platform query.
- **Important Constraint:** Using `root.width` / `root.height` inside child layout properties creates Slint binding-loop warnings and must be avoided.

---

## PHASE 2 — Professional UI/UX Audit

### Severity Key
- **CRITICAL:** Breaks usability, clips controls, or blocks accessibility.
- **HIGH:** Significantly degrades perceived quality, clarity, or keyboard efficiency.
- **MEDIUM:** Visual inconsistency, weak hierarchy, or missing micro-feedback.
- **LOW:** Polish opportunity.

### 2.1 System-Wide Findings
| ID | Severity | Area | Problem Found | Recommended Improvement |
|---|---|---|---|---|
| SYS-01 | **CRITICAL** | Fixed Modals (`studio.slint:1357`, `1402`) | Quiz Settings modal (`480×468px`) and Quiz Preview modal (`780×540px`) use hardcoded sizes with **no `ScrollView`**. At `1280×720 @ 150%` (`~480px` logical height), Preview overflows vertically and Settings nearly fills the entire window. | Convert all modals to responsive `min(maxW, parent.width - 32px)` / `min(maxH, parent.height - 32px)` with internal `ScrollView` and pinned footer actions. |
| SYS-02 | **CRITICAL** | Scrolling Lists (`studio.slint:1230`, `1280`) | **Templates** and **Media Library** lists have **no `ScrollView`** and use `alignment: start;`. Once a user adds 4+ templates or assets, items clip off the bottom edge. | Wrap both lists in `ScrollView { vertical-stretch: 1; content-width: self.visible-width; }` and remove `alignment: start;` on the outer container. |
| SYS-03 | **HIGH** | Keyboard Focus Visibility | `QButton`, `QIconButton`, `QNavItem`, `QToggle`, `QListRow`, and `QAnswerOptionButton` lack `FocusScope` / visible focus rings. Only `QTextField`, `QTextArea`, and `QSearchInput` show focus borders. | Add a consistent `focus-ring` token and `has-focus` border styling + keyboard activation (`Enter`/`Space`) on interactive primitives where Slint supports clean focus order. |
| SYS-04 | **HIGH** | Box Soup & Flat Elevation | Nearly every pane, metric, list item, header, and input uses a uniform `1px #263247` border with zero shadows. Toolbars, sidebars, and modals feel visually flat and boxy instead of layered. | Shift to **hairline pane dividers** (`1px` subtle `Rectangle`) + **tonal surface separation** + soft `drop-shadow-*` exclusively on floating layers (modals, command palette, popups, toast). |
| SYS-05 | **HIGH** | No Tooltips on Icon-Only Controls | Undo, Redo, Star, Trash, Theme Toggle, About, and Remove Option icons have no tooltips or labels. First-time users must guess their function. | Add a lightweight shared `QTooltip` or clear compact hover hint pill for icon-only buttons. |
| SYS-06 | **MEDIUM** | Typography & Tabular Numerals | No bundled font or explicit `letter-spacing` scale. Section labels (`WORKSPACE`, `INSPECTOR`) use ad-hoc `"  WORKSPACE"` leading spaces for alignment instead of padding. | Remove hacky leading spaces; establish strict `font-size` / `font-weight` / `letter-spacing` tokens. Use consistent spacing padding across sidebar headers. |
| SYS-07 | **MEDIUM** | Hover/Active Border Consistency (`inputs.slint:23`) | `QButton` has a no-op `border-color: ta.has-hover ? Theme.border : Theme.border;`. Secondary buttons lack subtle border brightening on hover. | Add `border-hover` semantic token so every secondary button and row lifts clearly on hover. |
| SYS-08 | **MEDIUM** | Dialog Transitions & Shadows (`overlays.slint`) | `QConfirmDialog`, `QAboutDialog`, `QCommandPalette`, and `QToast` have no `drop-shadow`, no semantic icons on toasts (check / alert), and snap in abruptly. | Add floating shadows (`drop-shadow-blur: 24px`), crisp toast status icons, and subtle opacity/fade animations respecting `reduced-motion`. |
| SYS-09 | **MEDIUM** | Light Mode Depth Separation (`tokens.slint`) | In Light mode, `QBadge` and `QTextField` both share `#F1F5F9` (`elevated`), weakening interactive affordance for inputs. | Give inputs clean `#FFFFFF` fill with slightly crisper border (`#D4D4D8` / `#CBD5E1`) on a soft neutral canvas. |
| SYS-10 | **LOW** | Studio Preview Modal Poll Consistency (`studio.slint:1439`) | Studio's Preview modal doesn't pass `is-poll` to `QAnswerOptionButton` (unlike Viewer, which was already fixed). | Pass `is-poll` consistently so Studio Preview matches Viewer behavior 1:1. |

### 2.2 Screen-by-Screen Findings
- **Studio Dashboard:** Oversized 3 metric cards (`Quizzes: 1`, `Templates: 0`, `Media Assets: 0`) waste prime vertical space while pushing Recent Quizzes down. Better as a sleek **compact stats strip** + prominent **Create / Import bar** + clean **Recent Quizzes list** with rich row affordances.
- **Studio Quiz Library:** Functional after recent fixes; would benefit from hairline list rows (instead of repeated full bordered cards), subtle favorite star highlight, and clear **status badges** (`Draft` / `Ready`).
- **Studio Quiz Editor:** 3-pane layout works at `1280×720 @ 150%`, but both Explorer and Inspector use heavy nested `QCard` borders. Using tonal surface shifts + single `1px` vertical dividers gives dramatically more breathing room and focus on the question canvas.
- **Studio Templates & Media Library:** Empty states are clear; need `ScrollView` (SYS-02) and consistent `padding: Theme.space-6`.
- **Viewer Welcome:** Strong hero hierarchy and zero raw path exposure. Can be elevated with a refined **Recent Quizzes** list featuring hairline rows, subtle hover chevron/action reveal, and crisp `Offline` dot indicator.
- **Viewer Quiz Info:** Responsive bounds & `QDropdown` (`PopupWindow`) work well. Can refine label spacing, Game Mode helper subtitle (explaining Individual / Team / Self-Paced), and modal elevation.
- **Viewer Presentation Stage:** Smooth 60 FPS timer bar, crisp red/green feedback, and poll blue highlight are excellent. Keycap badges (`1` `2` `3` `4` / `A` `B`) and stronger projector typography hierarchy will make it feel unmistakably premium.
- **Viewer Results & Leaderboard:** Clean summary metrics and deterministic ranking. Upgrading #1 rank with a subtle medal/accent tint and replacing 4 heavy bordered cards with a crisp tonal metric strip reduces box clutter.

---

## PHASE 3 — Three Distinct Design Concepts

### Concept A — **Linear Precision** *(Recommended)*
1. **Philosophy & Identity:** Surgical, calm, ultra-crisp desktop software inspired by **Linear** and **Things 3**. Zero decorative noise; every pixel serves authoring speed in Studio and instant readability in Viewer.
2. **Color Palette (HEX):**
   - **Dark:** Canvas `#0A0A0C` | Surface/Pane `#111114` | Elevated `#18181C` | Hover `#1F1F25` | Pressed `#26262E` | Hairline Border `#27272A` (`#3F3F46` hover) | Text `#FAFAFA` / `#A1A1AA` / `#71717A` | Primary Action `#FAFAFA` (ink `#0A0A0C`) | Accent `#5E6AD2` (hover `#6E7BF2`, subtle `#181A2E`) | Success `#22C55E` (bg `#0D2617`) | Warning `#F59E0B` (bg `#271C0B`) | Error `#EF4444` (bg `#291214`).
   - **Light:** Canvas `#F7F7F9` | Surface `#FFFFFF` | Elevated `#EFEFF3` | Hover `#E7E7EC` | Border `#E2E2E8` (`#C9C9D4` hover) | Text `#111114` / `#52525B` / `#71717A` | Primary Action `#111114` (ink `#FFFFFF`) | Accent `#4F46E5` (subtle `#EEF2FF`).
3. **Typography:** Clean geometric sans (system `Segoe UI` with refined weight contrast until a bundled `.ttf` like Inter/Onest is approved): Display `26px/700`, H1 `20px/700`, H2 `15px/600`, Body `13px/400–500`, Label/Nav `13px/500`, Meta/Badge `11px/600` (`letter-spacing: 0.4px` on uppercase section headers).
4. **Layout & Spacing:** Strict `4px` grid (`4/8/12/16/20/24/32`). **Borderless-first panes** separated by single `1px` dividers (`QDivider`), NOT nested full-box cards. Compact `30–32px` controls in Studio; spacious `52–56px` targets in Viewer.
5. **Sidebar & Navigation:** Flat `#111114` rail with `1px` right divider. Active item uses subtle `#1F1F25` fill + `2px` crisp `#5E6AD2` left indicator bar (no bordered box around nav items!). Uppercase section headers (`10.5px`, proper padding, no leading spaces).
6. **Buttons, Inputs, Dialogs & Menus:** Hairline `1px` secondary buttons that brighten border on hover; crisp `#FAFAFA` primary CTA; inline `kbd` shortcut pills in Command Palette & key actions; floating dialogs & `PopupWindow` menus with soft multi-layer drop shadows (`blur: 24px`, `offset-y: 8px`).
7. **Iconography:** Existing 24 monochrome SVGs (`16px` nav/toolbar, `14px` inline buttons, `20px` empty states), muted by default, brightening to `#FAFAFA` / `#5E6AD2` on active/hover.
8. **States:** Hover lifts fill & border subtly; Focus shows crisp `1.5px` `#5E6AD2` ring; Active/Pressed darkens 1 step; Disabled `opacity: 0.4`.
9. **Motion & Micro-interactions:** Crisp `110ms` hover/press, `160ms` modal/toast fades, `0ms` linear 60 FPS timer bar, full `reduced-motion` toggle respected.
10. **Main Screen Look:**
    - **Studio Dashboard:** Clean greeting header with inline compact workspace stats (`1 quiz · 0 templates · 0 media`), single refined Quick Create bar (`title input + Create + Import`), and hairline **Recent Quizzes** list rows with subtle status dot & `Open` button.
    - **Viewer Welcome:** Calm centered presentation hero on `#0A0A0C` with crisp `Open Quiz File` CTA, hairline-separated **Recent Quizzes** & **Recent Sessions** rail on the right.

---

### Concept B — **Raycast Graphite**
1. **Philosophy & Identity:** Tactile, keyboard-first power-tool aesthetic inspired by **Raycast** — warm dark graphite surfaces, subtle top-edge light bevels, bold keycap hints, and crisp immediate feedback.
2. **Color Palette (HEX):**
   - **Dark:** Canvas `#0D0D0F` | Surface `#151519` | Elevated `#1E1E24` | Hover `#27272F` | Border `#2E2E38` | Top Highlight `#FFFFFF14` | Text `#F5F5F7` / `#A8A8B3` / `#6F6F7A` | Primary Action `#FFFFFF` (ink `#0D0D0F`) | Accent `#3B82F6` (secondary `#FF6363` reserved for timer urgency/destructive only) | Success `#30D158` | Warning `#FFD60A` | Error `#FF453A`.
   - **Light:** Canvas `#F2F2F5` | Surface `#FFFFFF` | Elevated `#E9E9EE` | Border `#D6D6DF` | Text `#121216` / `#50505C` / `#7A7A86` | Accent `#2563EB`.
3. **Typography:** Crisp high-contrast hierarchy with bold keycaps (`11px/700` monospace-feel badges) alongside `13px` UI copy and `24px/700` projector prompts.
4. **Layout & Spacing:** Slightly tighter tool-belt density (`32px` controls, `12px–16px` pane gutters), **elevated floating command header**, and subtle inner-bevel cards for primary focal areas only.
5. **Sidebar & Navigation:** Compact rail with pill-style active selection (`radius: 8px`) and subtle top-border highlight.
6. **Buttons, Inputs, Dialogs & Menus:** Tactile buttons with slight shadow lift; prominent **`⌘K` / `Ctrl+K`** trigger pill in the toolbar; bold dark keycap chips (`A`, `B`, `1`, `2`) on Viewer answer buttons.
7. **Iconography:** Crisp monochrome SVGs inside tinted `26×26` rounded-square containers for list rows and quick actions.
8. **States:** Strong focus glow/border in `#3B82F6`, distinct pressed inset shift, crisp red urgency pulse when timer `≤ 5s`.
9. **Motion:** Snappy `130ms` state transitions, rapid dialog entrance, crisp highlight sweeps.
10. **Main Screen Look:** Feels like a high-craft developer/presenter command deck — unmistakable `Ctrl+K` bar, tactile Quick Actions strip, bold keycap hints throughout.
- **Tradeoff:** Richer visual chrome and bevels require strict restraint in Studio's 3-pane editor on `1280×720 @ 150%` so panels don't feel busy.

---

### Concept C — **Arc Calm Editorial**
1. **Philosophy & Identity:** Warm, focused, classroom-first editorial elegance inspired by **Arc Browser** and **Notion** — preserves Quizora's signature deep-navy identity from the official website while upgrading depth, whitespace, and warmth.
2. **Color Palette (HEX):**
   - **Dark:** Frame `#050811` | Inset Canvas `#0A101E` | Surface `#10182B` | Elevated `#162038` | Border `#FFFFFF14` (`#FFFFFF24` hover) | Text `#FFFFFF` / `#9DAAC0` / `#6E7D96` | Primary Action `#FFFFFF` (ink `#050811`) | Accent `#2563EB` (light `#60A5FA`, subtle `#122347`) | Success `#34D399` | Warning `#FBBF24` | Error `#F87171`.
   - **Light:** Frame `#EFECE6` | Inset Canvas `#FAF9F6` | Surface `#FFFFFF` | Elevated `#F3F1EC` | Border `#E4E0D8` | Text `#141821` / `#4B5568` / `#788296` | Accent `#2563EB`.
3. **Typography:** Airy editorial scale — Display `30px/700`, H1 `22px/700`, Body `13.5px`, generous spacing around projector questions.
4. **Layout & Spacing:** **Arc-style window-within-window frame** (subtle `8px` rounded inset workspace sitting inside the `#050811` shell/sidebar frame) with generous breathing room.
5. **Sidebar & Navigation:** Transparent rail sitting directly on `#050811` shell with soft rounded white-tinted active pill (`#FFFFFF12`) — zero hard borders.
6. **Buttons, Inputs, Dialogs & Menus:** Soft `8px`–`12px` radii, warm paper Light mode, calm hairline borders, spacious confirmation dialogs.
7. **Iconography:** Existing 24 SVGs with soft slate tinting; crisp active contrast.
8. **States:** Gentle `180ms` hover fills, calm cobalt focus outline, subtle disabled fade.
9. **Motion:** Smooth `180ms` transitions respecting `reduced-motion`.
10. **Main Screen Look:** Distinctly warm, calm, and cohesive with `moderathor12.github.io/Quizora-website/` — Viewer looks like a keynote stage; Studio feels like Notion/Arc for educators.
- **Tradeoff:** Inset framing and airier spacing slightly reduce available pixel width inside Studio's 3-pane editor on compact `1280×720 @ 150%` displays.

---

## PHASE 4 — Recommended Direction & Complete Design System

### Recommendation: **Concept A — Linear Precision**
**Why it wins for Quizora 2.0:**
1. **Best fit for both apps (45%):** Eliminates box soup inside Studio's dense 3-pane editor (`~853×480` logical px at `150%` DPI) while delivering stark, distraction-free projector clarity in Viewer.
2. **Fixes real audit defects directly (25%):** Hairline pane dividers + tonal elevation immediately solve SYS-04 and SYS-09, and native desktop keyboard affordances solve SYS-03/05.
3. **Highest legibility & accessibility (20%):** Neutral obsidian/zinc grays provide cleaner WCAG contrast ratios for emerald/amber/rose semantics than navy-tinted surfaces.
4. **Clean Slint 1.9 implementation (10%):** Zero fragile nested shadows or heavy GPU blurs — fast on Intel UHD Graphics and software renderer fallback.

*(If strict color continuity with the navy website is preferred over neutral obsidian, we can also swap Concept A's precision layout/dividers onto Concept C's navy palette.)*

### Design System Token Architecture (Preview for Concept A)
- **Surfaces:** `bg` (`#0A0A0C` / `#F7F7F9`), `surface` (`#111114` / `#FFFFFF`), `elevated` (`#18181C` / `#EFEFF3`), `input-bg` (`#141418` / `#FFFFFF`), `hover` (`#1F1F25` / `#E7E7EC`), `pressed` (`#26262E` / `#DCDCE4`).
- **Borders:** `border` (`#27272A` / `#E2E2E8`), `border-subtle` (`#1C1C20` / `#ECECF1`), `border-hover` (`#3F3F46` / `#C9C9D4`), `focus-ring` (`#5E6AD2` / `#4F46E5`).
- **Text:** `text-primary` (`#FAFAFA` / `#111114`), `text-secondary` (`#A1A1AA` / `#52525B`), `text-muted` (`#71717A` / `#71717A`).
- **Radii:** `radius-sm: 4px` (badges/keycaps), `radius-md: 6px` (buttons/inputs/rows), `radius-lg: 10px` (dialogs/cards), `radius-xl: 12px` (hero/stage).
- **Elevation (Floating Layers Only):** `shadow-popup` (`blur: 16px, offset-y: 6px, #00000055`), `shadow-modal` (`blur: 28px, offset-y: 12px, #00000077`).
- **Motion:** `anim-fast: 110ms`, `anim-normal: 160ms`, `timer-bar: 0ms` linear 60 FPS; all gated by `Theme.reduced-motion`.
- **New/Upgraded Shared Components:**
  - Responsive `QModal` shell with `ScrollView` + drop shadow (fixes SYS-01).
  - `QListRow` hairline mode (replaces heavy card stacks in Library, Recent Quizzes, Templates, Media).
  - `QKbdHint` compact keycap pill (`Ctrl+S`, `F5`, `Ctrl+K`, `1`, `2`).
  - `QToast` with semantic status icon + subtle fade.
  - `QButton` / `QIconButton` / `QNavItem` with `border-hover` + `focus-ring` polish.

---

## Approval Gate (Before Phase 5 Implementation)

No code has been changed. Please choose:

1. **A — Linear Precision** *(Recommended)*
2. **B — Raycast Graphite**
3. **C — Arc Calm Editorial**
4. **A+C Hybrid** *(Linear Precision layout & hairline system with Quizora's navy website palette)*

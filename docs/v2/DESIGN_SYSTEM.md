# Quizora 2.0 — Design System Specification

## 1. Visual Philosophy (Antigravity-Inspired)

- **Dark-first precision:** Deep charcoal surfaces (`#111315` -> `#171A1D` -> `#1D2125` -> `#242A30`) with subtle `1px` borders (`#2A3036`), compact navigation, and restrained accent colors (`#8B9CFB`, `#79C8D8`).
- **Complete Light Theme:** Balanced neutral light canvas (`#F7F8FA`, `#FFFFFF`, `#F0F2F5`) with high-contrast text (`#111315`, `#525866`) and accessible accent (`#4F63E7`).
- **4px Grid:** All padding, gaps, and heights align to `4px` increments (`space-1: 4px` through `space-8: 32px`).
- **Crisp Desktop Geometry:** Restrained radii (`4px`, `6px`, `8px`), no oversized rounded cards, no decorative gradients.

## 2. Shared Component Library (`crates/quizora-ui`)

- **Inputs:** `QButton`, `QIconButton`, `QTextField`, `QTextArea`, `QSearchInput`, `QToggle`, `QDropdown`
- **Surfaces:** `QBadge`, `QCard`, `QDivider`, `QProgressBar`, `QInspectorSection`, `QListRow`, `QEmptyState`
- **Navigation:** `QNavItem`, `QTabItem`, `QToolbar`, `QCommandPalette`
- **Overlays:** `QConfirmDialog`, `QAboutDialog`, `QToast`
- **Quiz Primitives:** `QLogoMark`, `QTimerPill`, `QAnswerOptionButton`

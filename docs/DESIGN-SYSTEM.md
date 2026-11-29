# Quizora Design System

## Design Tokens

All styling uses CSS custom properties defined in `tokens.css` (zero hardcoded component colors):

- **Primary:** `#2459D6`
- **Secondary:** `#172554`
- **Accent:** `#60A5FA`
- **Background:** `#F8FAFC`
- **Surface:** `#FFFFFF`
- **Primary Text:** `#0F172A`
- **Secondary Text:** `#64748B`
- **Border:** `#E2E8F0`
- **Success / Warning / Error:** `#16A34A` / `#F59E0B` / `#DC2626`
- **Typography:** `Inter`, system fallback fonts.

## Brand Logo

`QuizoraLogo` in `@quizora/ui` provides a consistent minimalist mark combining the letter **Q** with a play arrow inside its ring, supporting `primary` and `compact` variants on `light` and `dark` surfaces.

## Data-Driven Themes

Studio Preview and Viewer share 5 built-in themes defined in `@quizora/shared-types`:
`classic_blue`, `midnight`, `minimal_light`, `neon`, and `classroom`.

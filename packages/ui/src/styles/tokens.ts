/**
 * Canonical Quizora Design System tokens and runtime stylesheet injector.
 * Works across Vite, Vitest, Node/SSR, and Tauri 2 without external font requests.
 */

export const QUIZORA_COLORS = {
  dark: {
    canvas: '#121317',
    surface: '#1B1D23',
    subtle: '#23262E',
    hover: '#2A2E38',
    border: '#30333B',
    borderStrong: '#434752',
    accent: '#1A73E8',
    accentHover: '#3B82F6',
    textPrimary: '#F3F4F6',
    textSecondary: '#9CA3AF',
    textMuted: '#6B7280',
    success: '#22C55E',
    warning: '#F59E0B',
    danger: '#EF4444',
  },
  light: {
    canvas: '#F6F7F9',
    surface: '#FFFFFF',
    subtle: '#EEF1F5',
    hover: '#E8ECF2',
    border: '#E4E7EC',
    borderStrong: '#CBD2DC',
    accent: '#1A73E8',
    accentHover: '#1557B0',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    success: '#16A34A',
    warning: '#D97706',
    danger: '#DC2626',
  },
} as const;

export const QUIZORA_MOTION = {
  fastMs: 140,
  normalMs: 200,
  slowMs: 280,
  easing: 'cubic-bezier(0.2, 0, 0, 1)',
} as const;

export const QUIZORA_TYPOGRAPHY = {
  display:
    "'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  ui: "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, 'Cascadia Code', Consolas, Menlo, monospace",
} as const;

export const QUIZORA_TOKENS_CSS = `
:root, [data-theme="dark"] {
  color-scheme: dark;
  --font-display: ${QUIZORA_TYPOGRAPHY.display};
  --font-ui: ${QUIZORA_TYPOGRAPHY.ui};
  --font-mono: ${QUIZORA_TYPOGRAPHY.mono};
  --text-xs: 11px; --text-sm: 13px; --text-base: 14px; --text-md: 16px;
  --text-lg: 20px; --text-xl: 24px; --text-stage: clamp(22px, 2.6vw, 34px);
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px;
  --space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px;
  --radius-sm: 6px; --radius-md: 8px; --radius-lg: 12px; --radius-xl: 16px; --radius-full: 9999px;
  --duration-fast: 140ms; --duration-normal: 200ms; --duration-slow: 280ms;
  --ease-standard: ${QUIZORA_MOTION.easing};
  --z-dropdown: 100; --z-sticky: 200; --z-modal: 400; --z-toast: 500; --z-tooltip: 600;
  --opacity-disabled: 0.45;
  --color-bg-canvas: #121317; --color-bg-surface: #1B1D23; --color-bg-subtle: #23262E;
  --color-bg-hover: #2A2E38; --color-border: #30333B; --color-border-strong: #434752;
  --color-accent: #1A73E8; --color-accent-hover: #3B82F6; --color-accent-subtle: rgba(59, 130, 246, 0.16);
  --color-text-primary: #F3F4F6; --color-text-secondary: #9CA3AF; --color-text-muted: #6B7280;
  --color-text-on-accent: #FFFFFF;
  --color-success: #22C55E; --color-success-bg: rgba(34, 197, 94, 0.14);
  --color-warning: #F59E0B; --color-warning-bg: rgba(245, 158, 11, 0.14);
  --color-danger: #EF4444; --color-danger-bg: rgba(239, 68, 68, 0.14);
  --color-overlay: rgba(0, 0, 0, 0.62);
  --shadow-sm: 0 1px 2px rgba(0,0,0,0.28); --shadow-md: 0 6px 18px rgba(0,0,0,0.36); --shadow-lg: 0 18px 40px rgba(0,0,0,0.48);
  --focus-ring: 0 0 0 2px #1B1D23, 0 0 0 4px #3B82F6;
  --color-background: var(--color-bg-canvas); --color-surface: var(--color-bg-surface);
  --color-primary: var(--color-accent); --color-primary-hover: var(--color-accent-hover);
  --color-primary-subtle: var(--color-accent-subtle); --color-text-tertiary: var(--color-text-muted);
  --color-text-on-primary: var(--color-text-on-accent); --color-error: var(--color-danger);
  --color-error-bg: var(--color-danger-bg); --color-interactive-hover: var(--color-bg-hover);
  --font-family-base: var(--font-ui);
}
[data-theme="light"] {
  color-scheme: light;
  --color-bg-canvas: #F6F7F9; --color-bg-surface: #FFFFFF; --color-bg-subtle: #EEF1F5;
  --color-bg-hover: #E8ECF2; --color-border: #E4E7EC; --color-border-strong: #CBD2DC;
  --color-accent: #1A73E8; --color-accent-hover: #1557B0; --color-accent-subtle: rgba(26, 115, 232, 0.10);
  --color-text-primary: #0F172A; --color-text-secondary: #475569; --color-text-muted: #64748B;
  --color-text-on-accent: #FFFFFF;
  --color-success: #16A34A; --color-success-bg: #ECFDF5;
  --color-warning: #D97706; --color-warning-bg: #FFFBEB;
  --color-danger: #DC2626; --color-danger-bg: #FEF2F2;
  --color-overlay: rgba(15, 23, 42, 0.50);
  --shadow-sm: 0 1px 2px rgba(15,23,42,0.06); --shadow-md: 0 4px 12px rgba(15,23,42,0.08); --shadow-lg: 0 16px 36px rgba(15,23,42,0.14);
  --focus-ring: 0 0 0 2px #FFFFFF, 0 0 0 4px #1A73E8;
}
.q-focusable:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.q-tabular { font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; }
}
`;

const STYLE_ELEMENT_ID = 'quizora-ui-tokens';

/**
 * Idempotently injects Quizora CSS variables into document.head.
 * Safe in SSR/Node/Vitest environments where document may be absent.
 */
export function ensureQuizoraStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = QUIZORA_TOKENS_CSS;
  document.head.appendChild(style);
}

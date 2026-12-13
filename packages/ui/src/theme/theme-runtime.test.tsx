import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  QUIZORA_COLORS,
  QUIZORA_TOKENS_CSS,
  ensureQuizoraStyles,
  getSystemTheme,
  resolveTheme,
  applyThemeToDocument,
  ThemeProvider,
  useTheme,
} from '../index';

function ThemeProbe() {
  const { preference, resolvedTheme, setPreference } = useTheme();
  return (
    <div data-testid="probe" data-resolved={resolvedTheme}>
      <span data-testid="pref">{preference}</span>
      <span data-testid="resolved">{resolvedTheme}</span>
      <button type="button" onClick={() => setPreference('light')}>
        Set Light
      </button>
      <button type="button" onClick={() => setPreference('dark')}>
        Set Dark
      </button>
      <button type="button" onClick={() => setPreference('system')}>
        Set System
      </button>
    </div>
  );
}

describe('Quizora Design Tokens & Theme Runtime', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = '';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('defines canonical palette, motion, and reduced-motion tokens', () => {
    expect(QUIZORA_COLORS.dark.canvas).toBe('#121317');
    expect(QUIZORA_COLORS.dark.surface).toBe('#1B1D23');
    expect(QUIZORA_COLORS.dark.border).toBe('#30333B');
    expect(QUIZORA_COLORS.light.canvas).toBe('#F6F7F9');
    expect(QUIZORA_COLORS.light.surface).toBe('#FFFFFF');
    expect(QUIZORA_COLORS.light.border).toBe('#E4E7EC');
    expect(QUIZORA_COLORS.dark.accent).toBe('#1A73E8');

    expect(QUIZORA_TOKENS_CSS).toContain('--duration-fast: 140ms');
    expect(QUIZORA_TOKENS_CSS).toContain('--duration-normal: 200ms');
    expect(QUIZORA_TOKENS_CSS).toContain('--duration-slow: 280ms');
    expect(QUIZORA_TOKENS_CSS).toContain('--focus-ring:');
    expect(QUIZORA_TOKENS_CSS).toContain('prefers-reduced-motion: reduce');
  });

  it('injects #quizora-ui-tokens style tag idempotently', () => {
    ensureQuizoraStyles();
    ensureQuizoraStyles();
    const tags = document.querySelectorAll('#quizora-ui-tokens');
    expect(tags).toHaveLength(1);
    expect(tags[0].textContent).toContain('#121317');
  });

  it('resolves dark, light, and system themes and applies them to documentElement', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false, media: '(prefers-color-scheme: dark)' }))
    );
    expect(getSystemTheme()).toBe('light');
    expect(resolveTheme('system', 'light')).toBe('light');
    expect(resolveTheme('system', 'dark')).toBe('dark');
    expect(resolveTheme('dark', 'light')).toBe('dark');

    expect(applyThemeToDocument('system')).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');

    expect(applyThemeToDocument('dark')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('handles ThemeProvider switching, localStorage persistence, and matchMedia change events', async () => {
    const user = userEvent.setup();
    let changeHandler: ((e: MediaQueryListEvent) => void) | null = null;
    const removeEventListener = vi.fn();

    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        media: '(prefers-color-scheme: dark)',
        addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => {
          changeHandler = cb;
        },
        removeEventListener,
        addListener: vi.fn(),
        removeListener: vi.fn(),
      }))
    );

    const onPreferenceChange = vi.fn();
    const { unmount } = render(
      <ThemeProvider
        initialPreference="dark"
        storageKey="quizora_theme_test"
        onPreferenceChange={onPreferenceChange}
      >
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
    expect(screen.getByTestId('probe')).toHaveAttribute('data-resolved', 'dark');

    await user.click(screen.getByRole('button', { name: 'Set Light' }));
    expect(screen.getByTestId('resolved')).toHaveTextContent('light');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem('quizora_theme_test')).toBe('light');
    expect(onPreferenceChange).toHaveBeenCalledWith('light');

    await user.click(screen.getByRole('button', { name: 'Set System' }));
    expect(screen.getByTestId('pref')).toHaveTextContent('system');
    expect(screen.getByTestId('resolved')).toHaveTextContent('light');

    act(() => {
      changeHandler?.({ matches: true } as MediaQueryListEvent);
    });
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');

    unmount();
    expect(removeEventListener).toHaveBeenCalled();
  });

  it('supports legacy matchMedia addListener/removeListener fallback', () => {
    const addListener = vi.fn();
    const removeListener = vi.fn();
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        media: '(prefers-color-scheme: dark)',
        addListener,
        removeListener,
      }))
    );

    const { unmount } = render(
      <ThemeProvider initialPreference="system">
        <ThemeProbe />
      </ThemeProvider>
    );
    expect(addListener).toHaveBeenCalled();
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
    unmount();
    expect(removeListener).toHaveBeenCalled();
  });

  it('handles restricted/throwing localStorage and SSR/absent matchMedia safely', async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    vi.stubGlobal('matchMedia', undefined);

    expect(getSystemTheme()).toBe('dark');

    render(
      <ThemeProvider initialPreference="light" storageKey="restricted_key">
        <ThemeProbe />
      </ThemeProvider>
    );
    expect(screen.getByTestId('resolved')).toHaveTextContent('light');

    await user.click(screen.getByRole('button', { name: 'Set Dark' }));
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
  });

  it('is SSR/Node-safe when document is undefined', () => {
    const origDoc = globalThis.document;
    vi.stubGlobal('document', undefined);
    expect(() => ensureQuizoraStyles()).not.toThrow();
    expect(applyThemeToDocument('light')).toBe('light');
    vi.stubGlobal('document', origDoc);
  });

  it('provides safe fallback when useTheme is called outside ThemeProvider', () => {
    render(<ThemeProbe />);
    expect(screen.getByTestId('pref')).toHaveTextContent('dark');
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
  });
});

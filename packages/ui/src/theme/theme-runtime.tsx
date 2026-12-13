import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ensureQuizoraStyles } from '../styles/tokens';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveTheme(
  preference: ThemePreference,
  systemTheme: ResolvedTheme = getSystemTheme()
): ResolvedTheme {
  return preference === 'system' ? systemTheme : preference;
}

export function applyThemeToDocument(
  preference: ThemePreference,
  systemTheme?: ResolvedTheme
): ResolvedTheme {
  const resolved = resolveTheme(preference, systemTheme);
  ensureQuizoraStyles();
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}

function readStoredPreference(storageKey?: string): ThemePreference | null {
  if (!storageKey || typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(storageKey);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore storage access errors in restricted webviews
  }
  return null;
}

function writeStoredPreference(storageKey: string | undefined, pref: ThemePreference): void {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, pref);
  } catch {
    // Ignore storage access errors
  }
}

export interface ThemeProviderProps {
  children: ReactNode;
  initialPreference?: ThemePreference;
  storageKey?: string;
  onPreferenceChange?: (preference: ThemePreference) => void;
}

export function ThemeProvider({
  children,
  initialPreference = 'dark',
  storageKey,
  onPreferenceChange,
}: ThemeProviderProps) {
  const [preference, setPreferenceState] = useState<ThemePreference>(
    () => readStoredPreference(storageKey) ?? initialPreference
  );
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());

  const resolvedTheme = useMemo(
    () => resolveTheme(preference, systemTheme),
    [preference, systemTheme]
  );

  // Apply synchronously on mount & updates to avoid theme flash
  useEffect(() => {
    applyThemeToDocument(preference, systemTheme);
  }, [preference, systemTheme]);

  // Listen for OS theme changes when in system mode
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => {
      setSystemTheme(e.matches ? 'dark' : 'light');
    };
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handler);
      return () => mql.removeEventListener('change', handler);
    }
    // Legacy WebView fallback
    mql.addListener(handler);
    return () => mql.removeListener(handler);
  }, []);

  const setPreference = useCallback(
    (next: ThemePreference) => {
      setPreferenceState(next);
      writeStoredPreference(storageKey, next);
      onPreferenceChange?.(next);
    },
    [storageKey, onPreferenceChange]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, resolvedTheme, setPreference }),
    [preference, resolvedTheme, setPreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    // Safe fallback when a component renders outside ThemeProvider
    return {
      preference: 'dark',
      resolvedTheme: 'dark',
      setPreference: () => undefined,
    };
  }
  return ctx;
}

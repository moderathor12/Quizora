import type { QuizThemeId } from '@quizora/quiz-schema';

// ─── Data-Driven Quiz Themes ──────────────────────────────────────────────────

export interface QuizThemeDefinition {
  id: QuizThemeId;
  name: string;
  description: string;
  isDark: boolean;
  tokens: {
    primary: string;
    primaryHover: string;
    accent: string;
    background: string;
    surface: string;
    textPrimary: string;
    textSecondary: string;
    border: string;
    optionBackground: string;
    optionBorder: string;
  };
}

export const QUIZ_THEMES: Record<QuizThemeId, QuizThemeDefinition> = {
  classic_blue: {
    id: 'classic_blue',
    name: 'Classic Blue',
    description: 'Clean, confident Quizora default',
    isDark: false,
    tokens: {
      primary: '#2459D6',
      primaryHover: '#1E4BBF',
      accent: '#60A5FA',
      background: '#F8FAFC',
      surface: '#FFFFFF',
      textPrimary: '#0F172A',
      textSecondary: '#64748B',
      border: '#E2E8F0',
      optionBackground: '#FFFFFF',
      optionBorder: '#CBD5E1',
    },
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    description: 'Deep navy presentation theme for dim classrooms',
    isDark: true,
    tokens: {
      primary: '#60A5FA',
      primaryHover: '#3B82F6',
      accent: '#93C5FD',
      background: '#0F172A',
      surface: '#1E293B',
      textPrimary: '#F8FAFC',
      textSecondary: '#94A3B8',
      border: '#334155',
      optionBackground: '#1E293B',
      optionBorder: '#475569',
    },
  },
  minimal_light: {
    id: 'minimal_light',
    name: 'Minimal Light',
    description: 'High-contrast distraction-free reading surface',
    isDark: false,
    tokens: {
      primary: '#172554',
      primaryHover: '#1E3A8A',
      accent: '#2459D6',
      background: '#FFFFFF',
      surface: '#F8FAFC',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      border: '#E2E8F0',
      optionBackground: '#F8FAFC',
      optionBorder: '#CBD5E1',
    },
  },
  neon: {
    id: 'neon',
    name: 'Neon',
    description: 'Vibrant high-energy dark contrast',
    isDark: true,
    tokens: {
      primary: '#38BDF8',
      primaryHover: '#0EA5E9',
      accent: '#A855F7',
      background: '#090D16',
      surface: '#111827',
      textPrimary: '#F9FAFB',
      textSecondary: '#9CA3AF',
      border: '#1F2937',
      optionBackground: '#172033',
      optionBorder: '#374151',
    },
  },
  classroom: {
    id: 'classroom',
    name: 'Classroom',
    description: 'Warm, projector-friendly chalkboard-inspired contrast',
    isDark: false,
    tokens: {
      primary: '#16A34A',
      primaryHover: '#15803D',
      accent: '#2459D6',
      background: '#F0FDF4',
      surface: '#FFFFFF',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      border: '#BBF7D0',
      optionBackground: '#FFFFFF',
      optionBorder: '#86EFAC',
    },
  },
};

export const QUIZ_THEME_LIST: QuizThemeDefinition[] = Object.values(QUIZ_THEMES);

export function getQuizTheme(id?: QuizThemeId): QuizThemeDefinition {
  if (!id || !(id in QUIZ_THEMES)) {
    return QUIZ_THEMES.classic_blue;
  }
  return QUIZ_THEMES[id];
}

import { describe, it, expect } from 'vitest';
import {
  QUIZ_THEMES,
  QUIZ_THEME_LIST,
  getQuizTheme,
  getTranslations,
  TRANSLATIONS,
} from '../src/index';

describe('shared-types themes', () => {
  it('defines all 5 built-in themes with complete tokens', () => {
    expect(QUIZ_THEME_LIST).toHaveLength(5);
    for (const theme of QUIZ_THEME_LIST) {
      expect(theme.tokens.primary).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(theme.tokens.background).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(theme.tokens.surface).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(theme.tokens.textPrimary).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
    expect(getQuizTheme('midnight')).toBe(QUIZ_THEMES.midnight);
    expect(getQuizTheme(undefined)).toBe(QUIZ_THEMES.classic_blue);
  });
});

describe('shared-types i18n', () => {
  it('has matching keys for English (en) and Azerbaijani (az)', () => {
    const en = getTranslations('en');
    const az = getTranslations('az');
    expect(Object.keys(TRANSLATIONS)).toEqual(['en', 'az']);
    expect(Object.keys(az)).toEqual(Object.keys(en));
    expect(Object.keys(az.common)).toEqual(Object.keys(en.common));
    expect(Object.keys(az.nav)).toEqual(Object.keys(en.nav));
    expect(Object.keys(az.editor)).toEqual(Object.keys(en.editor));
    expect(Object.keys(az.viewer)).toEqual(Object.keys(en.viewer));
  });
});

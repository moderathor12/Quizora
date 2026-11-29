import { create } from 'zustand';
import { getTranslations, type AppLocale, type TranslationDictionary } from '@quizora/shared-types';
import { getLocalePreference, setLocalePreference } from '../services/preferences-service';

interface I18nState {
  locale: AppLocale;
  t: TranslationDictionary;
  initialized: boolean;
  initLocale: () => Promise<void>;
  setLocale: (locale: AppLocale) => Promise<void>;
}

export const useI18nStore = create<I18nState>((set) => ({
  locale: 'en',
  t: getTranslations('en'),
  initialized: false,
  initLocale: async () => {
    const locale = await getLocalePreference();
    set({ locale, t: getTranslations(locale), initialized: true });
  },
  setLocale: async (locale) => {
    await setLocalePreference(locale);
    set({ locale, t: getTranslations(locale) });
  },
}));

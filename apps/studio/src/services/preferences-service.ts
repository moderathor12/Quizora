import type { AppLocale } from '@quizora/shared-types';
import { db, type LocalProfileRecord } from './database';

export async function getLocalProfile(): Promise<LocalProfileRecord> {
  const existing = await db.localProfile.get('local');
  if (existing) return existing;

  const now = new Date().toISOString();
  const defaultProfile: LocalProfileRecord = {
    id: 'local',
    displayName: 'Educator',
    language: 'en',
    theme: 'light',
    createdAt: now,
    updatedAt: now,
  };
  await db.localProfile.put(defaultProfile);
  return defaultProfile;
}

export async function saveLocalProfile(
  updates: Partial<Pick<LocalProfileRecord, 'displayName' | 'language' | 'theme'>>
): Promise<LocalProfileRecord> {
  const current = await getLocalProfile();
  const next: LocalProfileRecord = {
    ...current,
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  await db.localProfile.put(next);
  return next;
}

export async function getLocalePreference(): Promise<AppLocale> {
  const pref = await db.preferences.get('locale');
  if (pref?.value === 'az' || pref?.value === 'en') {
    return pref.value;
  }
  return 'en';
}

export async function setLocalePreference(locale: AppLocale): Promise<void> {
  await db.preferences.put({ key: 'locale', value: locale });
}

export * from './themes';
export * from './i18n';

export interface LocalProfile {
  displayName: string;
  avatarColor: string;
  preferredLanguage: 'en' | 'az';
  themePreference: 'light' | 'dark' | 'system';
}

export interface StoredSessionSummary {
  id: string;
  packageId: string;
  quizTitle: string;
  gameMode: string;
  startedAt: string;
  completedAt?: string;
  totalScore: number;
  status: 'in_progress' | 'completed' | 'abandoned';
  participantCount: number;
}

import Dexie, { type Table } from 'dexie';
import type { Quiz } from '@quizora/quiz-schema';

// ─── Database record types ─────────────────────────────────────────────────────

/** Stored locally alongside quiz data */
export interface QuizRecord {
  id: string;
  quiz: Quiz;
  /** Thumbnail blob URL for the cover image (derived) */
  coverThumbnail?: string;
  createdAt: string;
  updatedAt: string;
  /** Whether unsaved changes exist */
  isDraft: boolean;
}

export interface MediaAssetRecord {
  id: string;
  quizId: string;
  type: 'image' | 'audio' | 'video';
  mimeType: string;
  sizeBytes: number;
  originalFilename: string;
  /** Raw binary data */
  data: ArrayBuffer;
  createdAt: string;
}

export interface PreferencesRecord {
  key: string;
  value: unknown;
}

export interface RecentProjectRecord {
  id: string;
  quizId: string;
  title: string;
  openedAt: string;
}

export interface LocalProfileRecord {
  id: 'local'; // singleton
  displayName: string;
  language: string;
  theme: 'light' | 'dark' | 'system';
  createdAt: string;
  updatedAt: string;
}

// ─── Database ─────────────────────────────────────────────────────────────────

export class QuizoraDatabase extends Dexie {
  quizzes!: Table<QuizRecord, string>;
  mediaAssets!: Table<MediaAssetRecord, string>;
  preferences!: Table<PreferencesRecord, string>;
  recentProjects!: Table<RecentProjectRecord, string>;
  localProfile!: Table<LocalProfileRecord, string>;

  constructor() {
    super('QuizoraStudio');

    this.version(1).stores({
      quizzes: 'id, updatedAt, isDraft',
      mediaAssets: 'id, quizId, type',
      preferences: 'key',
      recentProjects: 'id, quizId, openedAt',
      localProfile: 'id',
    });
  }
}

export const db = new QuizoraDatabase();

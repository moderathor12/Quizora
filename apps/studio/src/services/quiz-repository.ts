import { v4 as uuidv4 } from 'uuid';
import { db, type QuizRecord } from './database';
import type { Quiz, Question, QuizSettings } from '@quizora/quiz-schema';
import { validateQuiz, checkQuizReadiness } from '@quizora/quiz-schema';
import {
  writeQuizxPackage,
  readQuizxPackage,
  type QuizxPackage,
  type PackageValidationResult,
} from '@quizora/quizx-core';
import { collectQuizAssetMap, storeImportedMediaAsset } from './media-service';

// ─── Quiz Repository ───────────────────────────────────────────────────────────
//
// All quiz storage operations go through this module.
// UI components never touch IndexedDB directly.
//

export function createDefaultSettings(): QuizSettings {
  return {
    shuffleQuestions: false,
    shuffleAnswers: true,
    defaultTimeLimitSeconds: 30,
    defaultPoints: 1000,
    timeBonusScoring: true,
    availableGameModes: ['individual', 'team', 'self_paced'],
    showCorrectAnswer: true,
    showExplanation: true,
    soundEnabled: true,
    language: 'en',
    theme: { id: 'classic_blue' },
  };
}

export function createNewQuiz(title = 'Untitled Quiz', author?: string): Quiz {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    title,
    author,
    status: 'draft',
    language: 'en',
    settings: createDefaultSettings(),
    questions: [],
    mediaAssets: [],
    createdAt: now,
    updatedAt: now,
    schemaVersion: '1.0.0',
  };
}

export async function saveQuiz(quiz: Quiz, isDraft = true): Promise<void> {
  if (!isDraft) {
    const validation = validateQuiz(quiz);
    if (!validation.valid) {
      throw new Error(
        `Quiz validation failed: ${validation.errors.map((e) => e.message).join(', ')}`
      );
    }
    const readiness = checkQuizReadiness(quiz);
    if (!readiness.valid) {
      throw new Error(
        `Quiz is not ready: ${readiness.errors.map((e) => e.message).join(', ')}`
      );
    }
  } else if (!quiz.id) {
    throw new Error('Quiz ID is required');
  }

  const now = new Date().toISOString();
  const record: QuizRecord = {
    id: quiz.id,
    quiz: {
      ...quiz,
      status: isDraft ? 'draft' : 'ready',
      updatedAt: now,
    },
    createdAt: quiz.createdAt,
    updatedAt: now,
    isDraft,
  };

  await db.quizzes.put(record);
}

export async function getQuiz(id: string): Promise<Quiz | null> {
  const record = await db.quizzes.get(id);
  return record?.quiz ?? null;
}

export async function getAllQuizzes(): Promise<QuizRecord[]> {
  return db.quizzes.orderBy('updatedAt').reverse().toArray();
}

export async function deleteQuiz(id: string): Promise<void> {
  await db.transaction('rw', db.quizzes, db.mediaAssets, db.recentProjects, async () => {
    await db.quizzes.delete(id);
    await db.mediaAssets.where('quizId').equals(id).delete();
    await db.recentProjects.where('quizId').equals(id).delete();
  });
}

export async function duplicateQuiz(id: string): Promise<Quiz> {
  const original = await getQuiz(id);
  if (!original) throw new Error(`Quiz ${id} not found`);

  const now = new Date().toISOString();
  const newQuizId = uuidv4();

  // Clone media assets so deleting one quiz doesn't delete shared media
  const mediaIdMap = new Map<string, string>();
  const origMedia = await db.mediaAssets.where('quizId').equals(id).toArray();
  const clonedAssets = [];

  for (const m of origMedia) {
    const newMediaId = uuidv4();
    mediaIdMap.set(m.id, newMediaId);
    await db.mediaAssets.put({
      ...m,
      id: newMediaId,
      quizId: newQuizId,
      createdAt: now,
    });
  }

  for (const a of original.mediaAssets) {
    const newId = mediaIdMap.get(a.id) ?? a.id;
    clonedAssets.push({ ...a, id: newId });
  }

  const copy: Quiz = {
    ...original,
    id: newQuizId,
    title: `${original.title} (Copy)`,
    coverMediaId: original.coverMediaId ? mediaIdMap.get(original.coverMediaId) : undefined,
    questions: original.questions.map((q) => ({
      ...q,
      id: uuidv4(),
      mediaId: q.mediaId ? (mediaIdMap.get(q.mediaId) ?? q.mediaId) : undefined,
    })) as Question[],
    mediaAssets: clonedAssets,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
  };

  await saveQuiz(copy, true);
  return copy;
}

export async function getQuizCount(): Promise<{ total: number; drafts: number }> {
  const all = await db.quizzes.toArray();
  const drafts = all.filter((r) => r.isDraft).length;
  return { total: all.length, drafts };
}

export async function searchQuizzes(query: string): Promise<QuizRecord[]> {
  const q = query.toLowerCase().trim();
  if (!q) return getAllQuizzes();

  const all = await getAllQuizzes();
  return all.filter(
    (r) =>
      r.quiz.title.toLowerCase().includes(q) ||
      r.quiz.description?.toLowerCase().includes(q) ||
      r.quiz.author?.toLowerCase().includes(q)
  );
}

export async function updateRecentProjects(quizId: string, title: string): Promise<void> {
  await db.recentProjects.put({
    id: quizId,
    quizId,
    title,
    openedAt: new Date().toISOString(),
  });

  const all = await db.recentProjects.orderBy('openedAt').reverse().toArray();
  if (all.length > 10) {
    const toDelete = all.slice(10).map((r) => r.id);
    await db.recentProjects.bulkDelete(toDelete);
  }
}

export async function getRecentProjects() {
  return db.recentProjects.orderBy('openedAt').reverse().limit(6).toArray();
}

// ─── .quizx Import & Export ───────────────────────────────────────────────────

export async function exportQuizPackage(quiz: Quiz): Promise<ArrayBuffer> {
  const readiness = checkQuizReadiness(quiz);
  if (!readiness.valid) {
    throw new Error(readiness.errors.map((e) => e.message).join('\n'));
  }

  const assetMap = await collectQuizAssetMap(quiz.mediaAssets);
  return writeQuizxPackage({ ...quiz, status: 'ready' }, assetMap);
}

export async function parseQuizPackageFile(
  file: File
): Promise<{ package: QuizxPackage; validation: PackageValidationResult }> {
  const buffer = await file.arrayBuffer();
  return readQuizxPackage(buffer);
}

export async function saveImportedPackage(pkg: QuizxPackage): Promise<Quiz> {
  const existing = await getQuiz(pkg.quiz.id);
  const now = new Date().toISOString();

  // If a quiz with the same ID already exists locally, assign a fresh ID so we never overwrite silently
  const targetQuiz: Quiz = existing
    ? {
        ...pkg.quiz,
        id: uuidv4(),
        title: `${pkg.quiz.title} (Imported)`,
        updatedAt: now,
      }
    : { ...pkg.quiz, updatedAt: now };

  for (const asset of targetQuiz.mediaAssets) {
    const bytes =
      pkg.assets.get(asset.path) ?? pkg.assets.get(`assets/${asset.path}`);
    if (bytes) {
      await storeImportedMediaAsset(targetQuiz.id, asset, bytes);
    }
  }

  await saveQuiz(targetQuiz, false);
  return targetQuiz;
}

// ─── Question helpers ──────────────────────────────────────────────────────────

export function createQuestion(
  type: Question['type'],
  order: number,
  defaults?: { points?: number; timeLimitSeconds?: number }
): Question {
  const base = {
    id: uuidv4(),
    text: '',
    points: defaults?.points ?? 1000,
    timeLimitSeconds: defaults?.timeLimitSeconds ?? 30,
    order,
  };

  switch (type) {
    case 'multiple_choice': {
      const optA = uuidv4();
      const optB = uuidv4();
      return {
        ...base,
        type: 'multiple_choice',
        options: [
          { id: optA, text: '' },
          { id: optB, text: '' },
        ],
        correctAnswerId: optA,
      };
    }
    case 'true_false':
      return { ...base, type: 'true_false', correctAnswer: 'true' };

    case 'multiple_select': {
      const optA = uuidv4();
      const optB = uuidv4();
      return {
        ...base,
        type: 'multiple_select',
        options: [
          { id: optA, text: '' },
          { id: optB, text: '' },
        ],
        correctAnswerIds: [optA],
        allowPartialCredit: false,
      };
    }
    case 'image_question': {
      const optA = uuidv4();
      const optB = uuidv4();
      return {
        ...base,
        type: 'image_question',
        mediaId: '',
        options: [
          { id: optA, text: '' },
          { id: optB, text: '' },
        ],
        correctAnswerId: optA,
      };
    }
    case 'fill_in_the_blank':
      return {
        ...base,
        type: 'fill_in_the_blank',
        acceptedAnswers: [''],
        caseSensitive: false,
        normalizeWhitespace: true,
      };

    case 'matching_pairs':
      return {
        ...base,
        type: 'matching_pairs',
        pairs: [
          { id: uuidv4(), left: '', right: '' },
          { id: uuidv4(), left: '', right: '' },
        ],
      };
  }
}

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import type { Quiz, Question, QuizSettings, MediaAsset } from '@quizora/quiz-schema';
import { saveQuiz } from '../services/quiz-repository';

// ─── Editor Store ──────────────────────────────────────────────────────────────
//
// Central state for the quiz editor with undo/redo history and autosave.
//

const MAX_HISTORY = 40;

interface EditorState {
  quiz: Quiz | null;
  selectedQuestionId: string | null;
  isDirty: boolean;
  isSaving: boolean;
  saveError: string | null;
  lastSavedAt: Date | null;
  past: Quiz[];
  future: Quiz[];
}

interface EditorActions {
  loadQuiz: (quiz: Quiz) => void;
  unloadQuiz: () => void;
  updateQuizMeta: (
    meta: Partial<Pick<Quiz, 'title' | 'description' | 'author' | 'language' | 'coverMediaId'>>
  ) => void;
  updateSettings: (settings: Partial<QuizSettings>) => void;
  addQuestion: (question: Question) => void;
  updateQuestion: (questionId: string, updates: Partial<Question>) => void;
  removeQuestion: (questionId: string) => void;
  moveQuestion: (questionId: string, direction: 'up' | 'down') => void;
  reorderQuestions: (questionIds: string[]) => void;
  duplicateQuestion: (questionId: string) => void;
  attachMediaAsset: (asset: MediaAsset, target: { kind: 'question'; questionId: string } | { kind: 'cover' }) => void;
  detachMediaAsset: (target: { kind: 'question'; questionId: string } | { kind: 'cover' }) => void;
  selectQuestion: (questionId: string | null) => void;
  undo: () => void;
  redo: () => void;
  saveNow: () => Promise<void>;
  markSaved: () => void;
  markSaving: () => void;
  markSaveError: (error: string) => void;
}

export type EditorStore = EditorState & EditorActions;

function pushHistory(state: EditorState, nextQuiz: Quiz): Partial<EditorState> {
  if (!state.quiz) return { quiz: nextQuiz, isDirty: true };
  const past = [...state.past.slice(-(MAX_HISTORY - 1)), state.quiz];
  return {
    quiz: nextQuiz,
    past,
    future: [],
    isDirty: true,
  };
}

export const useEditorStore = create<EditorStore>()(
  subscribeWithSelector((set, get) => ({
    quiz: null,
    selectedQuestionId: null,
    isDirty: false,
    isSaving: false,
    saveError: null,
    lastSavedAt: null,
    past: [],
    future: [],

    loadQuiz: (quiz) =>
      set({
        quiz,
        selectedQuestionId: quiz.questions[0]?.id ?? null,
        isDirty: false,
        saveError: null,
        past: [],
        future: [],
      }),

    unloadQuiz: () =>
      set({
        quiz: null,
        selectedQuestionId: null,
        isDirty: false,
        isSaving: false,
        saveError: null,
        past: [],
        future: [],
      }),

    updateQuizMeta: (meta) =>
      set((state) => {
        if (!state.quiz) return {};
        const nextQuiz: Quiz = {
          ...state.quiz,
          ...meta,
          updatedAt: new Date().toISOString(),
        };
        return pushHistory(state, nextQuiz);
      }),

    updateSettings: (settings) =>
      set((state) => {
        if (!state.quiz) return {};
        const nextQuiz: Quiz = {
          ...state.quiz,
          settings: { ...state.quiz.settings, ...settings },
          updatedAt: new Date().toISOString(),
        };
        return pushHistory(state, nextQuiz);
      }),

    addQuestion: (question) =>
      set((state) => {
        if (!state.quiz) return {};
        const nextQuiz: Quiz = {
          ...state.quiz,
          questions: [...state.quiz.questions, question],
          updatedAt: new Date().toISOString(),
        };
        return {
          ...pushHistory(state, nextQuiz),
          selectedQuestionId: question.id,
        };
      }),

    updateQuestion: (questionId, updates) =>
      set((state) => {
        if (!state.quiz) return {};
        const questions = state.quiz.questions.map((q) =>
          q.id === questionId ? ({ ...q, ...updates } as Question) : q
        );
        const nextQuiz: Quiz = {
          ...state.quiz,
          questions,
          updatedAt: new Date().toISOString(),
        };
        return pushHistory(state, nextQuiz);
      }),

    removeQuestion: (questionId) =>
      set((state) => {
        if (!state.quiz) return {};
        const questions = state.quiz.questions
          .filter((q) => q.id !== questionId)
          .map((q, i) => ({ ...q, order: i })) as Question[];
        const selectedId =
          state.selectedQuestionId === questionId
            ? (questions[0]?.id ?? null)
            : state.selectedQuestionId;
        const nextQuiz: Quiz = {
          ...state.quiz,
          questions,
          updatedAt: new Date().toISOString(),
        };
        return {
          ...pushHistory(state, nextQuiz),
          selectedQuestionId: selectedId,
        };
      }),

    moveQuestion: (questionId, direction) =>
      set((state) => {
        if (!state.quiz) return {};
        const idx = state.quiz.questions.findIndex((q) => q.id === questionId);
        if (idx === -1) return {};
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= state.quiz.questions.length) return {};

        const copy = [...state.quiz.questions];
        const [moved] = copy.splice(idx, 1);
        copy.splice(targetIdx, 0, moved);
        const questions = copy.map((q, i) => ({ ...q, order: i })) as Question[];

        return pushHistory(state, {
          ...state.quiz,
          questions,
          updatedAt: new Date().toISOString(),
        });
      }),

    reorderQuestions: (questionIds) =>
      set((state) => {
        if (!state.quiz) return {};
        const questionMap = new Map(state.quiz.questions.map((q) => [q.id, q]));
        const questions = questionIds
          .map((id, index) => {
            const q = questionMap.get(id);
            return q ? ({ ...q, order: index } as Question) : null;
          })
          .filter(Boolean) as Question[];
        return pushHistory(state, {
          ...state.quiz,
          questions,
          updatedAt: new Date().toISOString(),
        });
      }),

    duplicateQuestion: (questionId) =>
      set((state) => {
        if (!state.quiz) return {};
        const idx = state.quiz.questions.findIndex((q) => q.id === questionId);
        if (idx === -1) return {};
        const original = state.quiz.questions[idx];
        const copy: Question = {
          ...original,
          id: uuidv4(),
          order: idx + 1,
        };
        const nextQuestions = [...state.quiz.questions];
        nextQuestions.splice(idx + 1, 0, copy);
        const reindexed = nextQuestions.map((q, i) => ({ ...q, order: i })) as Question[];

        return {
          ...pushHistory(state, {
            ...state.quiz,
            questions: reindexed,
            updatedAt: new Date().toISOString(),
          }),
          selectedQuestionId: copy.id,
        };
      }),

    attachMediaAsset: (asset, target) =>
      set((state) => {
        if (!state.quiz) return {};
        const exists = state.quiz.mediaAssets.some((m) => m.id === asset.id);
        const mediaAssets = exists ? state.quiz.mediaAssets : [...state.quiz.mediaAssets, asset];

        if (target.kind === 'cover') {
          return pushHistory(state, {
            ...state.quiz,
            coverMediaId: asset.id,
            mediaAssets,
            updatedAt: new Date().toISOString(),
          });
        }

        const questions = state.quiz.questions.map((q) =>
          q.id === target.questionId ? ({ ...q, mediaId: asset.id } as Question) : q
        );

        return pushHistory(state, {
          ...state.quiz,
          questions,
          mediaAssets,
          updatedAt: new Date().toISOString(),
        });
      }),

    detachMediaAsset: (target) =>
      set((state) => {
        if (!state.quiz) return {};
        let nextCover = state.quiz.coverMediaId;
        let nextQuestions = state.quiz.questions;

        if (target.kind === 'cover') {
          nextCover = undefined;
        } else {
          nextQuestions = state.quiz.questions.map((q) =>
            q.id === target.questionId ? ({ ...q, mediaId: undefined } as Question) : q
          );
        }

        // Keep only assets still referenced
        const referencedIds = new Set<string>();
        if (nextCover) referencedIds.add(nextCover);
        for (const q of nextQuestions) {
          if (q.mediaId) referencedIds.add(q.mediaId);
        }
        const mediaAssets = state.quiz.mediaAssets.filter((m) => referencedIds.has(m.id));

        return pushHistory(state, {
          ...state.quiz,
          coverMediaId: nextCover,
          questions: nextQuestions,
          mediaAssets,
          updatedAt: new Date().toISOString(),
        });
      }),

    selectQuestion: (questionId) => set({ selectedQuestionId: questionId }),

    undo: () =>
      set((state) => {
        if (state.past.length === 0 || !state.quiz) return {};
        const previous = state.past[state.past.length - 1];
        const past = state.past.slice(0, -1);
        const future = [state.quiz, ...state.future];
        return {
          quiz: previous,
          past,
          future,
          isDirty: true,
          selectedQuestionId:
            previous.questions.some((q) => q.id === state.selectedQuestionId)
              ? state.selectedQuestionId
              : (previous.questions[0]?.id ?? null),
        };
      }),

    redo: () =>
      set((state) => {
        if (state.future.length === 0 || !state.quiz) return {};
        const next = state.future[0];
        const future = state.future.slice(1);
        const past = [...state.past, state.quiz];
        return {
          quiz: next,
          past,
          future,
          isDirty: true,
          selectedQuestionId:
            next.questions.some((q) => q.id === state.selectedQuestionId)
              ? state.selectedQuestionId
              : (next.questions[0]?.id ?? null),
        };
      }),

    saveNow: async () => {
      const { quiz, isSaving, markSaving, markSaved, markSaveError } = get();
      if (!quiz || isSaving) return;
      markSaving();
      try {
        await saveQuiz(quiz, true);
        markSaved();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Save failed';
        markSaveError(message);
      }
    },

    markSaved: () =>
      set({ isDirty: false, isSaving: false, saveError: null, lastSavedAt: new Date() }),

    markSaving: () => set({ isSaving: true }),

    markSaveError: (error) => set({ isSaving: false, saveError: error }),
  }))
);

// ─── Autosave subscription ─────────────────────────────────────────────────────

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
const AUTOSAVE_DELAY_MS = 1200;

useEditorStore.subscribe(
  (state) => state.isDirty,
  (isDirty) => {
    if (!isDirty) return;
    if (autosaveTimer) clearTimeout(autosaveTimer);

    autosaveTimer = setTimeout(() => {
      void useEditorStore.getState().saveNow();
    }, AUTOSAVE_DELAY_MS);
  }
);

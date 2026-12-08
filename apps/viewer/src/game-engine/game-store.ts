import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import type { GameMode, Question, Quiz } from '@quizora/quiz-schema';
import type { QuizxPackage } from '@quizora/quizx-core';
import {
  type GamePhase,
  type Participant,
  type AnswerRecord,
  type TimerState,
  type SessionResults,
  isValidTransition,
  createTimer,
  tickTimer,
  isTimerExpired,
  validateAnswer,
  calculateResults,
} from '@quizora/game-core';
import { saveSessionResults } from '../services/viewer-bridge';

// ─── Viewer Game Store (State-Driven Game Engine) ──────────────────────────────

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface EngineState {
  pkg: QuizxPackage | null;
  sessionId: string | null;
  gameMode: GameMode;
  phase: GamePhase;
  participants: Participant[];
  activeParticipantIndex: number;
  questionOrder: Question[];
  currentQuestionIndex: number;
  answers: AnswerRecord[];
  lastAnswerFeedback: {
    participantName: string;
    isCorrect: boolean;
    pointsEarned: number;
    timedOut: boolean;
  } | null;
  timer: TimerState;
  isPaused: boolean;
  startedAt: string | null;
  sessionResults: SessionResults | null;
  resultsSaved: boolean;
}

export interface EngineActions {
  loadPackage: (pkg: QuizxPackage) => void;
  unloadPackage: () => void;
  startSession: (mode: GameMode, participants: Omit<Participant, 'score'>[]) => void;
  beginAnswering: () => void;
  submitAnswer: (submission: {
    selectedIds?: string[];
    selectedText?: string;
    pairMap?: Record<string, string>;
    timedOut?: boolean;
  }) => void;
  tick: (nowMs: number) => void;
  togglePause: () => void;
  goToLeaderboard: () => void;
  nextQuestion: () => void;
  jumpToQuestionSelfPaced: (index: number) => void;
  finishGame: () => Promise<void>;
  resetToIdle: () => void;
}

export const useGameStore = create<EngineState & EngineActions>((set, get) => ({
  pkg: null,
  sessionId: null,
  gameMode: 'individual',
  phase: 'idle',
  participants: [],
  activeParticipantIndex: 0,
  questionOrder: [],
  currentQuestionIndex: 0,
  answers: [],
  lastAnswerFeedback: null,
  timer: createTimer(0),
  isPaused: false,
  startedAt: null,
  sessionResults: null,
  resultsSaved: false,

  loadPackage: (pkg) =>
    set({
      pkg,
      phase: 'ready',
      sessionId: null,
      participants: [],
      answers: [],
      sessionResults: null,
      resultsSaved: false,
    }),

  unloadPackage: () =>
    set({
      pkg: null,
      phase: 'idle',
      sessionId: null,
      participants: [],
      questionOrder: [],
      answers: [],
      sessionResults: null,
      resultsSaved: false,
    }),

  startSession: (mode, rawParticipants) => {
    const state = get();
    if (!state.pkg) return;

    const quiz: Quiz = state.pkg.quiz;
    const orderedQuestions = quiz.settings.shuffleQuestions
      ? shuffleArray(quiz.questions)
      : [...quiz.questions].sort((a, b) => a.order - b.order);

    const participants: Participant[] =
      rawParticipants.length > 0
        ? rawParticipants.map((p) => ({ ...p, score: 0 }))
        : [
            {
              id: uuidv4(),
              name: 'Player 1',
              type: mode === 'team' ? 'team' : 'individual',
              score: 0,
            },
          ];

    const firstQuestion = orderedQuestions[0];
    const timer = createTimer(firstQuestion?.timeLimitSeconds ?? 0);

    set({
      sessionId: uuidv4(),
      gameMode: mode,
      phase: 'question',
      participants,
      activeParticipantIndex: 0,
      questionOrder: orderedQuestions,
      currentQuestionIndex: 0,
      answers: [],
      lastAnswerFeedback: null,
      timer:
        firstQuestion && firstQuestion.timeLimitSeconds > 0
          ? { ...timer, isRunning: true, startedAt: performance.now() }
          : timer,
      isPaused: false,
      startedAt: new Date().toISOString(),
      sessionResults: null,
      resultsSaved: false,
    });
  },

  beginAnswering: () => {
    const { phase } = get();
    if (phase === 'question' && isValidTransition('question', 'answering')) {
      set({ phase: 'answering' });
    }
  },

  submitAnswer: (submission) => {
    const state = get();
    const {
      pkg,
      phase,
      questionOrder,
      currentQuestionIndex,
      participants,
      activeParticipantIndex,
      timer,
    } = state;
    if (!pkg || (phase !== 'question' && phase !== 'answering')) return;

    const question = questionOrder[currentQuestionIndex];
    const participant = participants[activeParticipantIndex];
    if (!question || !participant) return;

    const timeLimitMs = question.timeLimitSeconds * 1000;
    const responseTimeMs = timeLimitMs > 0 ? Math.max(0, timeLimitMs - timer.remainingMs) : 0;

    const validation = submission.timedOut
      ? { isCorrect: false, pointsEarned: 0, creditFraction: 0 }
      : validateAnswer(question, submission, {
          timeLimitMs,
          responseTimeMs,
          timeBonusScoringEnabled: pkg.quiz.settings.timeBonusScoring,
        });

    const selectedSummary = submission.selectedIds
      ? submission.selectedIds
      : submission.selectedText !== undefined
        ? [submission.selectedText]
        : submission.pairMap
          ? [JSON.stringify(submission.pairMap)]
          : [];

    const record: AnswerRecord = {
      participantId: participant.id,
      questionId: question.id,
      selectedAnswers: selectedSummary,
      isCorrect: validation.isCorrect,
      pointsEarned: validation.pointsEarned,
      responseTimeMs,
      submittedAt: new Date().toISOString(),
    };

    const updatedParticipants = participants.map((p, idx) =>
      idx === activeParticipantIndex ? { ...p, score: p.score + validation.pointsEarned } : p
    );

    set({
      phase: 'answer_reveal',
      participants: updatedParticipants,
      answers: [...state.answers, record],
      timer: { ...timer, isRunning: false },
      lastAnswerFeedback: {
        participantName: participant.name,
        isCorrect: validation.isCorrect,
        pointsEarned: validation.pointsEarned,
        timedOut: Boolean(submission.timedOut),
      },
    });
  },

  tick: (nowMs) => {
    const state = get();
    if (
      state.isPaused ||
      !state.timer.isRunning ||
      (state.phase !== 'question' && state.phase !== 'answering')
    ) {
      return;
    }

    const updated = tickTimer(state.timer, nowMs);
    if (isTimerExpired(updated)) {
      set({ timer: { ...updated, isRunning: false } });
      get().submitAnswer({ timedOut: true });
    } else {
      set({ timer: updated });
    }
  },

  togglePause: () => {
    const { isPaused, timer } = get();
    if (isPaused) {
      set({
        isPaused: false,
        timer:
          timer.durationSeconds > 0
            ? { ...timer, isRunning: true, startedAt: performance.now() }
            : timer,
      });
    } else {
      set({
        isPaused: true,
        timer: { ...timer, isRunning: false },
      });
    }
  },

  goToLeaderboard: () => {
    const { phase } = get();
    if (isValidTransition(phase, 'leaderboard')) {
      set({ phase: 'leaderboard' });
    }
  },

  nextQuestion: () => {
    const state = get();
    const { currentQuestionIndex, questionOrder, participants, activeParticipantIndex, gameMode } =
      state;

    // In individual or team mode with multiple participants, rotate active participant turn
    // OR advance question after everyone or per turn.
    // Standard shared-computer classroom turn: advance question & rotate next player/team!
    const nextIdx = currentQuestionIndex + 1;
    if (nextIdx >= questionOrder.length) {
      void get().finishGame();
      return;
    }

    const nextParticipantIdx =
      gameMode === 'self_paced' ? 0 : (activeParticipantIndex + 1) % participants.length;
    const nextQ = questionOrder[nextIdx];
    const timer = createTimer(nextQ.timeLimitSeconds);

    set({
      phase: 'question',
      currentQuestionIndex: nextIdx,
      activeParticipantIndex: nextParticipantIdx,
      lastAnswerFeedback: null,
      isPaused: false,
      timer:
        nextQ.timeLimitSeconds > 0
          ? { ...timer, isRunning: true, startedAt: performance.now() }
          : timer,
    });
  },

  jumpToQuestionSelfPaced: (index) => {
    const state = get();
    if (state.gameMode !== 'self_paced') return;
    const q = state.questionOrder[index];
    if (!q) return;
    const timer = createTimer(q.timeLimitSeconds);
    set({
      phase: 'question',
      currentQuestionIndex: index,
      lastAnswerFeedback: null,
      isPaused: false,
      timer:
        q.timeLimitSeconds > 0
          ? { ...timer, isRunning: true, startedAt: performance.now() }
          : timer,
    });
  },

  finishGame: async () => {
    const state = get();
    if (!state.pkg || !state.sessionId) return;

    const results = calculateResults(
      state.sessionId,
      state.pkg.quiz.title,
      state.participants,
      state.answers,
      state.questionOrder.length
    );

    set({
      phase: 'results',
      sessionResults: results,
      timer: { ...state.timer, isRunning: false },
    });

    if (!state.resultsSaved && state.startedAt) {
      await saveSessionResults(state.pkg.quiz.id, state.gameMode, state.startedAt, results);
      set({ resultsSaved: true });
    }
  },

  resetToIdle: () =>
    set((state) => ({
      phase: state.pkg ? 'ready' : 'idle',
      sessionId: null,
      participants: [],
      answers: [],
      lastAnswerFeedback: null,
      sessionResults: null,
      resultsSaved: false,
    })),
}));

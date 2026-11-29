import type { GameMode } from '@quizora/quiz-schema';

// ─── Game State Machine ────────────────────────────────────────────────────────

/**
 * The game session progresses through these states in order.
 * Illegal transitions are rejected by the engine.
 */
export type GamePhase =
  | 'idle'
  | 'ready'
  | 'question'
  | 'answering'
  | 'answer_reveal'
  | 'leaderboard'
  | 'results';

// Legal transitions graph
const VALID_TRANSITIONS: Record<GamePhase, GamePhase[]> = {
  idle: ['ready'],
  ready: ['question'],
  question: ['answering'],
  answering: ['answer_reveal'],
  answer_reveal: ['leaderboard', 'question', 'results'],
  leaderboard: ['question', 'results'],
  results: ['idle'],
};

export function isValidTransition(from: GamePhase, to: GamePhase): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

// ─── Participant ───────────────────────────────────────────────────────────────

export interface Participant {
  id: string;
  name: string;
  type: 'individual' | 'team';
  /** Team color hex (for team mode) */
  color?: string;
  score: number;
}

// ─── Answer Record ─────────────────────────────────────────────────────────────

export interface AnswerRecord {
  participantId: string;
  questionId: string;
  /** Selected answer IDs, text values, or pair mappings */
  selectedAnswers: string[];
  isCorrect: boolean;
  pointsEarned: number;
  /** Time taken to answer in milliseconds */
  responseTimeMs: number;
  submittedAt: string; // ISO datetime
}

// ─── Game Session State ────────────────────────────────────────────────────────

export interface GameSession {
  id: string;
  quizId: string;
  quizTitle: string;
  gameMode: GameMode;
  phase: GamePhase;
  participants: Participant[];
  /** Shuffled question order if shuffle enabled */
  questionOrder: string[];
  /** Index into questionOrder */
  currentQuestionIndex: number;
  answers: AnswerRecord[];
  startedAt: string;
  completedAt?: string;
  /** Timer state */
  timerState: TimerState;
}

// ─── Timer State ───────────────────────────────────────────────────────────────

export interface TimerState {
  durationSeconds: number;
  remainingMs: number;
  isRunning: boolean;
  startedAt?: number; // performance.now() timestamp
}

export function createTimer(durationSeconds: number): TimerState {
  return {
    durationSeconds,
    remainingMs: durationSeconds * 1000,
    isRunning: false,
  };
}

export function tickTimer(timer: TimerState, nowMs: number): TimerState {
  if (!timer.isRunning || timer.startedAt === undefined) return timer;
  const elapsed = nowMs - timer.startedAt;
  const remaining = Math.max(0, timer.remainingMs - elapsed);
  return { ...timer, remainingMs: remaining, startedAt: nowMs };
}

export function isTimerExpired(timer: TimerState): boolean {
  return timer.remainingMs <= 0;
}

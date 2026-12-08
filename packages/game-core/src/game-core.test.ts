import { describe, it, expect } from 'vitest';
import { randomUUID } from 'crypto';
import type {
  MultipleChoiceQuestion,
  TrueFalseQuestion,
  MultipleSelectQuestion,
  FillInTheBlankQuestion,
  MatchingPairsQuestion,
} from '@quizora/quiz-schema';
import {
  isValidTransition,
  createTimer,
  tickTimer,
  isTimerExpired,
  calculatePoints,
  validateAnswer,
  calculateResults,
  resultsToCSV,
} from '../src/index';

describe('game-core state transitions', () => {
  it('allows valid phase transitions and blocks invalid ones', () => {
    expect(isValidTransition('idle', 'ready')).toBe(true);
    expect(isValidTransition('ready', 'question')).toBe(true);
    expect(isValidTransition('question', 'answering')).toBe(true);
    expect(isValidTransition('answering', 'answer_reveal')).toBe(true);
    expect(isValidTransition('answer_reveal', 'leaderboard')).toBe(true);
    expect(isValidTransition('leaderboard', 'results')).toBe(true);

    expect(isValidTransition('idle', 'results')).toBe(false);
    expect(isValidTransition('question', 'results')).toBe(false);
  });
});

describe('game-core timer', () => {
  it('tracks countdown accurately and detects expiration', () => {
    const timer = createTimer(10);
    expect(timer.remainingMs).toBe(10000);
    expect(isTimerExpired(timer)).toBe(false);

    const running = { ...timer, isRunning: true, startedAt: 1000 };
    const after4s = tickTimer(running, 5000);
    expect(after4s.remainingMs).toBe(6000);
    expect(isTimerExpired(after4s)).toBe(false);

    const after12s = tickTimer(after4s, 13000);
    expect(after12s.remainingMs).toBe(0);
    expect(isTimerExpired(after12s)).toBe(true);
  });
});

describe('game-core scoring & validation', () => {
  it('awards deterministic points and optional time bonus', () => {
    const fixed = calculatePoints(1000, {
      timeLimitMs: 30000,
      responseTimeMs: 5000,
      timeBonusScoringEnabled: false,
    });
    expect(fixed).toBe(1000);

    const fast = calculatePoints(1000, {
      timeLimitMs: 30000,
      responseTimeMs: 0,
      timeBonusScoringEnabled: true,
    });
    expect(fast).toBe(1500);

    const slow = calculatePoints(1000, {
      timeLimitMs: 30000,
      responseTimeMs: 30000,
      timeBonusScoringEnabled: true,
    });
    expect(slow).toBe(1000);
  });

  it('validates multiple choice, true/false, multiple select, fill in blank, and matching pairs', () => {
    const ctx = { timeLimitMs: 30000, responseTimeMs: 15000, timeBonusScoringEnabled: false };

    const opt1 = randomUUID();
    const opt2 = randomUUID();
    const opt3 = randomUUID();

    const mc: MultipleChoiceQuestion = {
      id: randomUUID(),
      type: 'multiple_choice',
      text: '2+2?',
      points: 1000,
      timeLimitSeconds: 30,
      order: 0,
      options: [
        { id: opt1, text: '4' },
        { id: opt2, text: '5' },
      ],
      correctAnswerId: opt1,
    };
    expect(validateAnswer(mc, { selectedIds: [opt1] }, ctx).isCorrect).toBe(true);
    expect(validateAnswer(mc, { selectedIds: [opt2] }, ctx).pointsEarned).toBe(0);

    const tf: TrueFalseQuestion = {
      id: randomUUID(),
      type: 'true_false',
      text: 'Water boils at 100C',
      points: 1000,
      timeLimitSeconds: 20,
      order: 1,
      correctAnswer: 'true',
    };
    expect(validateAnswer(tf, { selectedIds: ['true'] }, ctx).isCorrect).toBe(true);
    expect(validateAnswer(tf, { selectedIds: ['false'] }, ctx).isCorrect).toBe(false);

    const ms: MultipleSelectQuestion = {
      id: randomUUID(),
      type: 'multiple_select',
      text: 'Prime numbers',
      points: 1000,
      timeLimitSeconds: 30,
      order: 2,
      options: [
        { id: opt1, text: '2' },
        { id: opt2, text: '3' },
        { id: opt3, text: '4' },
      ],
      correctAnswerIds: [opt1, opt2],
      allowPartialCredit: true,
    };
    const partial = validateAnswer(ms, { selectedIds: [opt1] }, ctx);
    expect(partial.isCorrect).toBe(false);
    expect(partial.pointsEarned).toBe(500);

    const fib: FillInTheBlankQuestion = {
      id: randomUUID(),
      type: 'fill_in_the_blank',
      text: 'Capital of Azerbaijan is ___',
      points: 1000,
      timeLimitSeconds: 30,
      order: 3,
      acceptedAnswers: ['Baku'],
      caseSensitive: false,
      normalizeWhitespace: true,
    };
    expect(validateAnswer(fib, { selectedText: '  baku  ' }, ctx).isCorrect).toBe(true);
    expect(validateAnswer(fib, { selectedText: 'Ganja' }, ctx).isCorrect).toBe(false);

    const p1 = randomUUID();
    const p2 = randomUUID();
    const mp: MatchingPairsQuestion = {
      id: randomUUID(),
      type: 'matching_pairs',
      text: 'Match countries to capitals',
      points: 1000,
      timeLimitSeconds: 45,
      order: 4,
      pairs: [
        { id: p1, left: 'Azerbaijan', right: 'Baku' },
        { id: p2, left: 'Japan', right: 'Tokyo' },
      ],
    };
    const halfMatch = validateAnswer(mp, { pairMap: { [p1]: 'Baku', [p2]: 'Baku' } }, ctx);
    expect(halfMatch.pointsEarned).toBe(500);
    expect(validateAnswer(mp, { pairMap: { [p1]: 'Baku', [p2]: 'Tokyo' } }, ctx).isCorrect).toBe(
      true
    );
  });
});

describe('game-core results & CSV', () => {
  it('computes rankings with ties and formats CSV safely', () => {
    const results = calculateResults(
      'sess-1',
      'Sample Quiz',
      [
        { id: 'p1', name: 'Team Alpha', type: 'team', score: 0 },
        { id: 'p2', name: 'Team "Beta"', type: 'team', score: 0 },
      ],
      [
        {
          participantId: 'p1',
          questionId: 'q1',
          selectedAnswers: ['a'],
          isCorrect: true,
          pointsEarned: 1200,
          responseTimeMs: 4000,
          submittedAt: new Date().toISOString(),
        },
        {
          participantId: 'p2',
          questionId: 'q1',
          selectedAnswers: ['b'],
          isCorrect: false,
          pointsEarned: 0,
          responseTimeMs: 8000,
          submittedAt: new Date().toISOString(),
        },
      ],
      1
    );

    expect(results.participantResults[0].rank).toBe(1);
    expect(results.participantResults[0].totalScore).toBe(1200);
    expect(results.participantResults[1].rank).toBe(2);

    const csv = resultsToCSV(results);
    expect(csv).toContain('Rank,Name,Score,Correct,Incorrect,Accuracy (%)');
    expect(csv).toContain('"Team Alpha",1200,1,0,100');
    expect(csv).toContain('"Team ""Beta""",0,0,1,0');
  });
});

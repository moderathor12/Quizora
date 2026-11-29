import { describe, it, expect } from 'vitest';
import {
  validateQuiz,
  checkQuizReadiness,
  validateQuestion,
  parseQuestion,
} from '../src/validation';
import type { Quiz } from '../src/quiz.schema';
import { randomUUID } from 'crypto';

function makeValidMCQuestion(order = 0) {
  const optionA = randomUUID();
  return {
    id: randomUUID(),
    type: 'multiple_choice',
    text: 'What is 2 + 2?',
    points: 1000,
    timeLimitSeconds: 30,
    order,
    options: [
      { id: optionA, text: '4' },
      { id: randomUUID(), text: '5' },
    ],
    correctAnswerId: optionA,
  };
}

function makeValidQuiz(overrides: Partial<Quiz> = {}): Quiz {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    title: 'Test Quiz',
    status: 'draft',
    language: 'en',
    settings: {
      shuffleQuestions: false,
      shuffleAnswers: true,
      defaultTimeLimitSeconds: 30,
      defaultPoints: 1000,
      timeBonusScoring: true,
      availableGameModes: ['individual'],
      showCorrectAnswer: true,
      showExplanation: true,
      soundEnabled: true,
      language: 'en',
    },
    questions: [makeValidMCQuestion(0)],
    mediaAssets: [],
    createdAt: now,
    updatedAt: now,
    schemaVersion: '1.0.0',
    ...overrides,
  } as unknown as Quiz;
}

describe('validateQuiz', () => {
  it('passes for a valid quiz', () => {
    const result = validateQuiz(makeValidQuiz());
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('fails when title is empty', () => {
    const quiz = makeValidQuiz({ title: '' });
    const result = validateQuiz(quiz);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'title')).toBe(true);
  });

  it('fails when questions array is missing', () => {
    const { questions: _q, ...quiz } = makeValidQuiz();
    const result = validateQuiz(quiz);
    expect(result.valid).toBe(false);
  });
});

describe('checkQuizReadiness', () => {
  it('passes for a ready quiz', () => {
    const result = checkQuizReadiness(makeValidQuiz());
    expect(result.valid).toBe(true);
  });

  it('fails when no questions', () => {
    const result = checkQuizReadiness(makeValidQuiz({ questions: [] }));
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'questions')).toBe(true);
  });
});

describe('validateQuestion', () => {
  it('validates a multiple choice question', () => {
    const result = validateQuestion(makeValidMCQuestion());
    expect(result.valid).toBe(true);
  });

  it('validates a true/false question', () => {
    const q = {
      id: randomUUID(),
      type: 'true_false',
      text: 'The sky is blue.',
      points: 1000,
      timeLimitSeconds: 20,
      order: 0,
      correctAnswer: 'true',
    };
    const result = validateQuestion(q);
    expect(result.valid).toBe(true);
  });

  it('fails multiple choice with no options', () => {
    const q = { ...makeValidMCQuestion(), options: [] };
    const result = validateQuestion(q);
    expect(result.valid).toBe(false);
  });

  it('validates fill in the blank', () => {
    const q = {
      id: randomUUID(),
      type: 'fill_in_the_blank',
      text: 'The capital of France is ___.',
      points: 500,
      timeLimitSeconds: 60,
      order: 0,
      acceptedAnswers: ['Paris', 'paris'],
      caseSensitive: false,
      normalizeWhitespace: true,
    };
    expect(validateQuestion(q).valid).toBe(true);
  });

  it('validates matching pairs', () => {
    const q = {
      id: randomUUID(),
      type: 'matching_pairs',
      text: 'Match the capitals.',
      points: 2000,
      timeLimitSeconds: 60,
      order: 0,
      pairs: [
        { id: randomUUID(), left: 'France', right: 'Paris' },
        { id: randomUUID(), left: 'Germany', right: 'Berlin' },
      ],
    };
    expect(validateQuestion(q).valid).toBe(true);
  });
});

describe('parseQuestion', () => {
  it('throws on invalid input', () => {
    expect(() => parseQuestion({ type: 'unknown_type' })).toThrow();
  });
});

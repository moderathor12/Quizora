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

  it('fails when question.id is duplicated in a quiz', () => {
    const q1 = makeValidMCQuestion(0);
    const q2 = makeValidMCQuestion(1);
    q2.id = q1.id;
    const result = validateQuiz(makeValidQuiz({ questions: [q1, q2] as Quiz['questions'] }));
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'questions.1.id')).toBe(true);
  });

  it('fails when mediaAsset.id is duplicated in a quiz', () => {
    const dupId = randomUUID();
    const result = validateQuiz(
      makeValidQuiz({
        mediaAssets: [
          {
            id: dupId,
            type: 'image',
            path: 'assets/images/a.png',
            mimeType: 'image/png',
            sizeBytes: 10,
          },
          {
            id: dupId,
            type: 'image',
            path: 'assets/images/b.png',
            mimeType: 'image/png',
            sizeBytes: 10,
          },
        ],
      })
    );
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'mediaAssets.1.id')).toBe(true);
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

  it('fails when option.mediaId references missing mediaAsset', () => {
    const q = makeValidMCQuestion(0);
    (q.options[0] as { id: string; text: string; mediaId?: string }).mediaId = randomUUID();
    const result = checkQuizReadiness(makeValidQuiz({ questions: [q] as Quiz['questions'] }));
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'questions[0].options[0].mediaId')).toBe(true);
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

  it('fails multiple choice when correctAnswerId is not in options', () => {
    const q = { ...makeValidMCQuestion(), correctAnswerId: randomUUID() };
    const result = validateQuestion(q);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'correctAnswerId')).toBe(true);
  });

  it('fails multiple choice when option.id is duplicated', () => {
    const dupId = randomUUID();
    const q = {
      ...makeValidMCQuestion(),
      options: [
        { id: dupId, text: 'A' },
        { id: dupId, text: 'B' },
      ],
      correctAnswerId: dupId,
    };
    const result = validateQuestion(q);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'options.1.id')).toBe(true);
  });

  it('fails image_question when correctAnswerId is not in options', () => {
    const optA = randomUUID();
    const q = {
      id: randomUUID(),
      type: 'image_question',
      text: 'Identify',
      mediaId: randomUUID(),
      points: 1000,
      timeLimitSeconds: 30,
      order: 0,
      options: [
        { id: optA, text: 'A' },
        { id: randomUUID(), text: 'B' },
      ],
      correctAnswerId: randomUUID(),
    };
    const result = validateQuestion(q);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'correctAnswerId')).toBe(true);
  });

  it('fails multiple_select when any correctAnswerIds entry is not in options', () => {
    const optA = randomUUID();
    const q = {
      id: randomUUID(),
      type: 'multiple_select',
      text: 'Pick all',
      points: 1000,
      timeLimitSeconds: 30,
      order: 0,
      options: [
        { id: optA, text: 'A' },
        { id: randomUUID(), text: 'B' },
      ],
      correctAnswerIds: [optA, randomUUID()],
    };
    const result = validateQuestion(q);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'correctAnswerIds.1')).toBe(true);
  });

  it('fails matching_pairs when pair.id is duplicated', () => {
    const dupId = randomUUID();
    const q = {
      id: randomUUID(),
      type: 'matching_pairs',
      text: 'Match',
      points: 1000,
      timeLimitSeconds: 30,
      order: 0,
      pairs: [
        { id: dupId, left: 'A', right: '1' },
        { id: dupId, left: 'B', right: '2' },
      ],
    };
    const result = validateQuestion(q);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'pairs.1.id')).toBe(true);
  });
});

describe('parseQuestion', () => {
  it('throws on invalid input', () => {
    expect(() => parseQuestion({ type: 'unknown_type' })).toThrow();
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { v4 as uuidv4 } from 'uuid';
import type { Quiz } from '@quizora/quiz-schema';
import { writeQuizxPackage, readQuizxPackage } from '@quizora/quizx-core';
import { useGameStore } from './game-engine/game-store';
import App from './app/App';

function buildFullQuiz(): Quiz {
  const now = new Date().toISOString();
  const mcA = uuidv4();
  const mcB = uuidv4();
  const msA = uuidv4();
  const msB = uuidv4();
  const imgId = uuidv4();
  const imgOptA = uuidv4();
  const imgOptB = uuidv4();
  const pair1 = uuidv4();
  const pair2 = uuidv4();

  return {
    id: uuidv4(),
    title: 'Cross-App Roundtrip Quiz',
    description: 'Tests all 6 question types from Studio export to Viewer playback',
    author: 'Quizora QA',
    status: 'ready',
    language: 'en',
    schemaVersion: '1.0.0',
    createdAt: now,
    updatedAt: now,
    settings: {
      shuffleQuestions: false,
      shuffleAnswers: false,
      defaultTimeLimitSeconds: 30,
      defaultPoints: 1000,
      timeBonusScoring: false,
      availableGameModes: ['individual', 'team', 'self_paced'],
      showCorrectAnswer: true,
      showExplanation: true,
      soundEnabled: false,
      language: 'en',
      theme: { id: 'classic_blue' },
    },
    mediaAssets: [
      {
        id: imgId,
        type: 'image',
        path: 'assets/images/sample.png',
        mimeType: 'image/png',
        sizeBytes: 4,
        originalFilename: 'sample.png',
      },
    ],
    questions: [
      {
        id: uuidv4(),
        type: 'multiple_choice',
        text: '2 + 2 = ?',
        points: 1000,
        timeLimitSeconds: 30,
        order: 0,
        options: [
          { id: mcA, text: '4' },
          { id: mcB, text: '5' },
        ],
        correctAnswerId: mcA,
      },
      {
        id: uuidv4(),
        type: 'true_false',
        text: 'The Earth orbits the Sun.',
        points: 1000,
        timeLimitSeconds: 20,
        order: 1,
        correctAnswer: 'true',
      },
      {
        id: uuidv4(),
        type: 'multiple_select',
        text: 'Select prime numbers',
        points: 1000,
        timeLimitSeconds: 30,
        order: 2,
        options: [
          { id: msA, text: '2' },
          { id: msB, text: '3' },
        ],
        correctAnswerIds: [msA, msB],
        allowPartialCredit: true,
      },
      {
        id: uuidv4(),
        type: 'image_question',
        text: 'What is shown?',
        mediaId: imgId,
        points: 1000,
        timeLimitSeconds: 30,
        order: 3,
        options: [
          { id: imgOptA, text: 'Diagram' },
          { id: imgOptB, text: 'Photo' },
        ],
        correctAnswerId: imgOptA,
      },
      {
        id: uuidv4(),
        type: 'fill_in_the_blank',
        text: 'Capital of France is ___',
        points: 1000,
        timeLimitSeconds: 30,
        order: 4,
        acceptedAnswers: ['Paris'],
        caseSensitive: false,
        normalizeWhitespace: true,
      },
      {
        id: uuidv4(),
        type: 'matching_pairs',
        text: 'Match countries to capitals',
        points: 1000,
        timeLimitSeconds: 45,
        order: 5,
        pairs: [
          { id: pair1, left: 'Azerbaijan', right: 'Baku' },
          { id: pair2, left: 'Japan', right: 'Tokyo' },
        ],
      },
    ],
  };
}

describe('Quizora Viewer', () => {
  beforeEach(() => {
    useGameStore.getState().unloadPackage();
  });

  it('renders HomeScreen on initial load', () => {
    render(<App />);
    expect(screen.getByText('Create. Export. Play.')).toBeInTheDocument();
    expect(screen.getByText('Open Quiz File')).toBeInTheDocument();
  });

  it('plays through a full .quizx package roundtrip (all 6 question types)', async () => {
    const quiz = buildFullQuiz();
    const assets = new Map<string, Uint8Array>([
      ['assets/images/sample.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
    ]);

    const buffer = await writeQuizxPackage(quiz, assets);
    const readResult = await readQuizxPackage(buffer);

    expect(readResult.validation.valid).toBe(true);
    expect(readResult.package).not.toBeNull();
    if (!readResult.package) throw new Error('Expected package');
    const pkg = readResult.package;

    const store = useGameStore.getState();
    store.loadPackage(pkg);
    expect(useGameStore.getState().phase).toBe('ready');

    store.startSession('individual', [{ id: uuidv4(), name: 'Alice', type: 'individual' }]);
    expect(useGameStore.getState().phase).toBe('question');
    expect(useGameStore.getState().questionOrder).toHaveLength(6);

    // Q1: MC
    const q1 = pkg.quiz.questions[0];
    if (q1.type === 'multiple_choice') {
      useGameStore.getState().submitAnswer({ selectedIds: [q1.correctAnswerId] });
    }
    expect(useGameStore.getState().lastAnswerFeedback?.isCorrect).toBe(true);
    useGameStore.getState().nextQuestion();

    // Q2: T/F
    useGameStore.getState().submitAnswer({ selectedIds: ['true'] });
    expect(useGameStore.getState().lastAnswerFeedback?.isCorrect).toBe(true);
    useGameStore.getState().nextQuestion();

    // Q3: MS
    const q3 = pkg.quiz.questions[2];
    if (q3.type === 'multiple_select') {
      useGameStore.getState().submitAnswer({ selectedIds: q3.correctAnswerIds });
    }
    expect(useGameStore.getState().lastAnswerFeedback?.isCorrect).toBe(true);
    useGameStore.getState().nextQuestion();

    // Q4: ImageQuestion
    const q4 = pkg.quiz.questions[3];
    if (q4.type === 'image_question') {
      useGameStore.getState().submitAnswer({ selectedIds: [q4.correctAnswerId] });
    }
    expect(useGameStore.getState().lastAnswerFeedback?.isCorrect).toBe(true);
    useGameStore.getState().nextQuestion();

    // Q5: FIB
    useGameStore.getState().submitAnswer({ selectedText: '  paris  ' });
    expect(useGameStore.getState().lastAnswerFeedback?.isCorrect).toBe(true);
    useGameStore.getState().nextQuestion();

    // Q6: MatchingPairs
    const q6 = pkg.quiz.questions[5];
    if (q6.type === 'matching_pairs') {
      const pairMap: Record<string, string> = {};
      for (const p of q6.pairs) pairMap[p.id] = p.right;
      useGameStore.getState().submitAnswer({ pairMap });
    }
    expect(useGameStore.getState().lastAnswerFeedback?.isCorrect).toBe(true);

    // Finish
    useGameStore.getState().nextQuestion();
    await new Promise((r) => setTimeout(r, 20));
    expect(useGameStore.getState().phase).toBe('results');
    expect(useGameStore.getState().sessionResults?.participantResults[0].totalScore).toBe(6000);
    expect(useGameStore.getState().sessionResults?.participantResults[0].accuracyPercent).toBe(100);
  });
});

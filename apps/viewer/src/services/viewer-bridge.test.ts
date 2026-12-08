import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { invoke } from '@tauri-apps/api/core';
import type { Quiz } from '@quizora/quiz-schema';
import { QUIZX_FORMAT_NAME, QUIZX_FORMAT_VERSION, type Manifest } from '@quizora/quizx-core';
import { openQuizxByPath, getRecentQuizzes } from './viewer-bridge';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

function makeValidQuiz(): Quiz {
  const now = new Date().toISOString();
  const optA = uuidv4();
  const optB = uuidv4();
  const imgId = uuidv4();

  return {
    id: uuidv4(),
    title: 'IPC Validation Quiz',
    description: 'Validates Tauri IPC responses',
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
      availableGameModes: ['individual'],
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
          { id: optA, text: '4' },
          { id: optB, text: '5' },
        ],
        correctAnswerId: optA,
      },
    ],
  };
}

function makeValidManifest(quiz: Quiz): Manifest {
  const now = new Date().toISOString();
  return {
    format: QUIZX_FORMAT_NAME,
    formatVersion: QUIZX_FORMAT_VERSION,
    packageId: quiz.id,
    title: quiz.title,
    author: quiz.author,
    description: quiz.description,
    createdAt: now,
    exportedAt: now,
    engineVersion: '1.0.0',
    minimumViewerVersion: '1.0.0',
    contentFile: 'quiz.json',
    questionCount: quiz.questions.length,
    hasMedia: quiz.mediaAssets.length > 0,
  };
}

// 4-byte PNG header in base64: [0x89, 0x50, 0x4e, 0x47] -> "iVBORw=="
const SAMPLE_PNG_B64 = 'iVBORw==';

describe('openQuizxByPath IPC validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      value: {},
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  it('accepts a valid open_quizx_file response and records recent quiz', async () => {
    const quiz = makeValidQuiz();
    const manifest = makeValidManifest(quiz);

    mockedInvoke.mockResolvedValueOnce({
      manifest,
      quiz,
      assetsBase64: { 'assets/images/sample.png': SAMPLE_PNG_B64 },
      warnings: [],
    });

    const result = await openQuizxByPath('C:\\quizzes\\sample.quizx');

    expect(result.validation.valid).toBe(true);
    expect(result.validation.errors).toHaveLength(0);
    expect(result.validation.warnings).toHaveLength(0);
    expect(result.package).not.toBeNull();
    expect(result.package?.assets.get('assets/images/sample.png')?.byteLength).toBe(4);
    expect(result.filePath).toBe('C:\\quizzes\\sample.quizx');
    expect(getRecentQuizzes()).toHaveLength(1);
    expect(getRecentQuizzes()[0].packageId).toBe(quiz.id);
  });

  it('rejects an invalid manifest without recording recent quiz', async () => {
    const quiz = makeValidQuiz();
    const manifest = { ...makeValidManifest(quiz), format: 'not-quizx' };

    mockedInvoke.mockResolvedValueOnce({
      manifest,
      quiz,
      assetsBase64: { 'assets/images/sample.png': SAMPLE_PNG_B64 },
      warnings: [],
    });

    const result = await openQuizxByPath('C:\\quizzes\\bad-manifest.quizx');

    expect(result.package).toBeNull();
    expect(result.validation.valid).toBe(false);
    expect(result.validation.errors.length).toBeGreaterThan(0);
    expect(result.filePath).toBe('C:\\quizzes\\bad-manifest.quizx');
    expect(getRecentQuizzes()).toHaveLength(0);
  });

  it('rejects an invalid quiz schema without recording recent quiz', async () => {
    const quiz = makeValidQuiz();
    const manifest = makeValidManifest(quiz);
    const invalidQuiz = { ...quiz, title: '' };

    mockedInvoke.mockResolvedValueOnce({
      manifest,
      quiz: invalidQuiz,
      assetsBase64: { 'assets/images/sample.png': SAMPLE_PNG_B64 },
      warnings: [],
    });

    const result = await openQuizxByPath('C:\\quizzes\\bad-quiz.quizx');

    expect(result.package).toBeNull();
    expect(result.validation.valid).toBe(false);
    expect(result.validation.errors.some((e) => e.code === 'QUIZ_SCHEMA_ERROR')).toBe(true);
    expect(getRecentQuizzes()).toHaveLength(0);
  });

  it('rejects an invalid mediaAsset without recording recent quiz', async () => {
    const quiz = makeValidQuiz();
    quiz.mediaAssets[0].mimeType = 'application/x-msdownload';
    const manifest = makeValidManifest(quiz);

    mockedInvoke.mockResolvedValueOnce({
      manifest,
      quiz,
      assetsBase64: { 'assets/images/sample.png': SAMPLE_PNG_B64 },
      warnings: [],
    });

    const result = await openQuizxByPath('C:\\quizzes\\bad-media.quizx');

    expect(result.package).toBeNull();
    expect(result.validation.valid).toBe(false);
    expect(result.validation.errors.some((e) => e.code === 'INVALID_MEDIA_ASSET')).toBe(true);
    expect(getRecentQuizzes()).toHaveLength(0);
  });

  it('rejects when extracted asset byteLength does not match asset.sizeBytes', async () => {
    const quiz = makeValidQuiz();
    quiz.mediaAssets[0].sizeBytes = 999;
    const manifest = makeValidManifest(quiz);

    mockedInvoke.mockResolvedValueOnce({
      manifest,
      quiz,
      assetsBase64: { 'assets/images/sample.png': SAMPLE_PNG_B64 },
      warnings: [],
    });

    const result = await openQuizxByPath('C:\\quizzes\\size-mismatch.quizx');

    expect(result.package).toBeNull();
    expect(result.validation.valid).toBe(false);
    expect(result.validation.errors.some((e) => e.code === 'ASSET_SIZE_MISMATCH')).toBe(true);
    expect(getRecentQuizzes()).toHaveLength(0);
  });

  it('emits MISSING_ASSET warning when a declared mediaAsset is absent from assets', async () => {
    const quiz = makeValidQuiz();
    const manifest = makeValidManifest(quiz);

    mockedInvoke.mockResolvedValueOnce({
      manifest,
      quiz,
      assetsBase64: {},
      warnings: [],
    });

    const result = await openQuizxByPath('C:\\quizzes\\missing-asset.quizx');

    expect(result.validation.valid).toBe(true);
    expect(result.package).not.toBeNull();
    expect(result.validation.warnings.some((w) => w.code === 'MISSING_ASSET')).toBe(true);
    expect(getRecentQuizzes()).toHaveLength(1);
  });
});

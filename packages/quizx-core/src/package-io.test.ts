import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { randomUUID } from 'crypto';
import type { Quiz } from '@quizora/quiz-schema';
import {
  writeQuizxPackage,
  readQuizxPackage,
  checkVersionCompatibility,
  isSafePath,
  QUIZX_FORMAT_NAME,
} from '../src/index';

function makeSampleQuiz(): Quiz {
  const now = new Date().toISOString();
  const optA = randomUUID();
  const imgId = randomUUID();

  return {
    id: randomUUID(),
    title: 'Geography Fundamentals',
    description: 'Offline-ready world geography quiz',
    author: 'Teacher A',
    status: 'ready',
    language: 'en',
    schemaVersion: '1.0.0',
    createdAt: now,
    updatedAt: now,
    settings: {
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
    },
    mediaAssets: [
      {
        id: imgId,
        type: 'image',
        path: 'assets/images/map.png',
        mimeType: 'image/png',
        sizeBytes: 4,
        originalFilename: 'map.png',
      },
    ],
    questions: [
      {
        id: randomUUID(),
        type: 'multiple_choice',
        text: 'What is the capital of Azerbaijan?',
        points: 1000,
        timeLimitSeconds: 30,
        order: 0,
        options: [
          { id: optA, text: 'Baku' },
          { id: randomUUID(), text: 'Ganja' },
        ],
        correctAnswerId: optA,
        explanation: 'Baku is the capital and largest city of Azerbaijan.',
      },
      {
        id: randomUUID(),
        type: 'image_question',
        text: 'Identify the landmark shown.',
        mediaId: imgId,
        points: 1000,
        timeLimitSeconds: 30,
        order: 1,
        options: [
          { id: optA, text: 'Maiden Tower' },
          { id: randomUUID(), text: 'Eiffel Tower' },
        ],
        correctAnswerId: optA,
      },
    ],
  };
}

describe('quizx-core package-io', () => {
  it('writes and reads a valid .quizx package with assets and checksum', async () => {
    const quiz = makeSampleQuiz();
    const assets = new Map<string, Uint8Array>([
      ['assets/images/map.png', new Uint8Array([137, 80, 78, 71])],
    ]);

    const buffer = await writeQuizxPackage(quiz, assets);
    expect(buffer.byteLength).toBeGreaterThan(0);

    const { package: pkg, validation } = await readQuizxPackage(buffer);
    expect(validation.valid).toBe(true);
    expect(validation.errors).toHaveLength(0);
    expect(pkg.manifest.format).toBe(QUIZX_FORMAT_NAME);
    expect(pkg.manifest.questionCount).toBe(2);
    expect(pkg.manifest.checksum).toBeTruthy();
    expect(pkg.quiz.title).toBe(quiz.title);
    expect(pkg.assets.get('assets/images/map.png')).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  it('rejects non-ZIP buffers', async () => {
    const badBuffer = new TextEncoder().encode('not a zip archive').buffer;
    const { validation } = await readQuizxPackage(badBuffer);
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('INVALID_ZIP');
  });

  it('rejects path traversal and unsafe entries', async () => {
    expect(isSafePath('../secret.txt')).toBe(false);
    expect(isSafePath('/etc/passwd')).toBe(false);
    expect(isSafePath('C:\\windows\\system32')).toBe(false);
    expect(isSafePath('assets/scripts/evil.js')).toBe(false);
    expect(isSafePath('assets/images/photo.png')).toBe(true);

    const zip = new JSZip();
    zip.file('../../evil.txt', 'pwnd');
    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    const { validation } = await readQuizxPackage(buf);
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('UNSAFE_PATH');
  });

  it('rejects incompatible major versions', async () => {
    const compat = checkVersionCompatibility('2.0', '1.0');
    expect(compat.compatible).toBe(false);

    const quiz = makeSampleQuiz();
    const buffer = await writeQuizxPackage(quiz, new Map([['assets/images/map.png', new Uint8Array([1])]]));
    const zip = await JSZip.loadAsync(buffer);
    const manifest = JSON.parse(await zip.file('manifest.json')!.async('text'));
    manifest.formatVersion = '2.0';
    zip.file('manifest.json', JSON.stringify(manifest));
    const tampered = await zip.generateAsync({ type: 'arraybuffer' });

    const { validation } = await readQuizxPackage(tampered);
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('VERSION_INCOMPATIBLE');
  });

  it('detects checksum tampering on quiz.json', async () => {
    const quiz = makeSampleQuiz();
    const buffer = await writeQuizxPackage(quiz, new Map([['assets/images/map.png', new Uint8Array([1])]]));
    const zip = await JSZip.loadAsync(buffer);
    const parsedQuiz = JSON.parse(await zip.file('quiz.json')!.async('text')) as Quiz;
    parsedQuiz.title = 'Tampered Title';
    zip.file('quiz.json', JSON.stringify(parsedQuiz));
    const tampered = await zip.generateAsync({ type: 'arraybuffer' });

    const { validation } = await readQuizxPackage(tampered);
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('CHECKSUM_MISMATCH');
  });
});

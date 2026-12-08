import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { zipSync } from 'fflate';
import { randomUUID } from 'crypto';
import type { Quiz } from '@quizora/quiz-schema';
import {
  writeQuizxPackage,
  readQuizxPackage,
  checkVersionCompatibility,
  isSafePath,
  QUIZX_FORMAT_NAME,
  QUIZX_LIMITS,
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
    const buffer = await writeQuizxPackage(
      quiz,
      new Map([['assets/images/map.png', new Uint8Array([1])]])
    );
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
    const buffer = await writeQuizxPackage(
      quiz,
      new Map([['assets/images/map.png', new Uint8Array([1])]])
    );
    const zip = await JSZip.loadAsync(buffer);
    const parsedQuiz = JSON.parse(await zip.file('quiz.json')!.async('text')) as Quiz;
    parsedQuiz.title = 'Tampered Title';
    zip.file('quiz.json', JSON.stringify(parsedQuiz));
    const tampered = await zip.generateAsync({ type: 'arraybuffer' });

    const { validation } = await readQuizxPackage(tampered);
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('CHECKSUM_MISMATCH');
  });

  it('fails closed when checksum is present and hashing is unavailable', async () => {
    const quiz = makeSampleQuiz();
    const buffer = await writeQuizxPackage(
      quiz,
      new Map([['assets/images/map.png', new Uint8Array([1])]])
    );
    const { validation } = await readQuizxPackage(buffer, {
      checksumFn: async () => undefined,
    });
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('CHECKSUM_UNAVAILABLE');
  });

  it('rejects invalid checksum format in manifest', async () => {
    const quiz = makeSampleQuiz();
    const buffer = await writeQuizxPackage(
      quiz,
      new Map([['assets/images/map.png', new Uint8Array([1])]])
    );
    const zip = await JSZip.loadAsync(buffer);
    const manifest = JSON.parse(await zip.file('manifest.json')!.async('text'));
    manifest.checksum = 'not-a-valid-sha256';
    zip.file('manifest.json', JSON.stringify(manifest));
    const tampered = await zip.generateAsync({ type: 'arraybuffer' });

    const { validation } = await readQuizxPackage(tampered);
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('MANIFEST_INVALID');
  });

  it('rejects null bytes and dangerous extensions in isSafePath and archives', async () => {
    expect(isSafePath('assets/images/photo.png\0.jpg')).toBe(false);
    expect(isSafePath('assets/images/payload.html')).toBe(false);
    expect(isSafePath('assets/images/payload.HTM')).toBe(false);
    expect(isSafePath('assets/images/evil.js')).toBe(false);
    expect(isSafePath('assets/images/evil.mjs')).toBe(false);
    expect(isSafePath('assets/images/evil.exe')).toBe(false);
    expect(isSafePath('assets/images/evil.ps1')).toBe(false);

    const zipped = zipSync({
      'assets/images/payload.html': new Uint8Array([60, 104, 116, 109, 108, 62]),
    });
    const { validation } = await readQuizxPackage(
      zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength)
    );
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('UNSAFE_PATH');
  });

  it('rejects malformed/corrupt ZIP buffers', async () => {
    // Starts with PK header but is truncated/corrupt
    const corrupt = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(30).fill(0xff)]);
    const { validation } = await readQuizxPackage(corrupt.buffer);
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('INVALID_ZIP');
  });

  it('rejects archives exceeding MAX_ENTRY_COUNT', async () => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i <= QUIZX_LIMITS.MAX_ENTRY_COUNT; i++) {
      files[`assets/images/img-${i}.png`] = new Uint8Array([1]);
    }
    const zipped = zipSync(files, { level: 0 });
    const { validation } = await readQuizxPackage(
      zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength)
    );
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('TOO_MANY_ENTRIES');
  });

  it('rejects highly compressed ZIP-bomb entries exceeding MAX_COMPRESSION_RATIO', async () => {
    // 2 MB of zeros compresses to ~2 KB (> 100:1 ratio and > 1 MB threshold)
    const bomb = new Uint8Array(2 * 1024 * 1024);
    const zipped = zipSync({ 'assets/images/bomb.png': bomb }, { level: 9 });
    const { validation } = await readQuizxPackage(
      zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength)
    );
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('COMPRESSION_RATIO_EXCEEDED');
  });

  it('rejects JSON entries exceeding MAX_JSON_SIZE_BYTES', async () => {
    const oversizedJson = new Uint8Array(QUIZX_LIMITS.MAX_JSON_SIZE_BYTES + 1024).fill(0x20);
    const zipped = zipSync({ 'quiz.json': oversizedJson }, { level: 0 });
    const { validation } = await readQuizxPackage(
      zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength)
    );
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('QUIZ_READ_ERROR');
  });

  it('rejects duplicate entry paths in ZIP archive', async () => {
    const zipped = zipSync(
      {
        'assets/images/a.png': new Uint8Array([1, 2, 3]),
        'assets/images/b.png': new Uint8Array([4, 5, 6]),
      },
      { level: 0 }
    );
    // Patch 'b.png' -> 'a.png' in raw ZIP bytes to create a duplicate entry
    const needle = new TextEncoder().encode('assets/images/b.png');
    const replacement = new TextEncoder().encode('assets/images/a.png');
    for (let i = 0; i <= zipped.length - needle.length; i++) {
      if (needle.every((b, j) => zipped[i + j] === b)) {
        zipped.set(replacement, i);
      }
    }
    const { validation } = await readQuizxPackage(
      zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength)
    );
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]?.code).toBe('DUPLICATE_ENTRY');
  });

  it('normalizes backslash separators in asset paths and ignores viewerVersion for format check', async () => {
    const quiz = makeSampleQuiz();
    const validBuf = await writeQuizxPackage(
      quiz,
      new Map([['assets/images/map.png', new Uint8Array([1, 2, 3])]])
    );
    const zipped = zipSync({
      'manifest.json': new Uint8Array(
        await (await JSZip.loadAsync(validBuf)).file('manifest.json')!.async('uint8array')
      ),
      'quiz.json': new Uint8Array(
        await (await JSZip.loadAsync(validBuf)).file('quiz.json')!.async('uint8array')
      ),
      'assets\\images\\map.png': new Uint8Array([1, 2, 3]),
    });
    const { package: pkg, validation } = await readQuizxPackage(
      zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength),
      { viewerVersion: '2.5.0' }
    );
    expect(validation.valid).toBe(true);
    expect(pkg.assets.get('assets/images/map.png')).toEqual(new Uint8Array([1, 2, 3]));
  });
});

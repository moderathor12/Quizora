import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import { db } from './services/database';
import {
  createNewQuiz,
  saveQuiz,
  getQuiz,
  getAllQuizzes,
  deleteQuiz,
  createQuestion,
  exportQuizPackage,
  saveImportedPackage,
} from './services/quiz-repository';
import {
  storeImportedMediaAsset,
  getMediaRecord,
  getMediaRecordsForQuiz,
} from './services/media-service';
import { readQuizxPackage, type QuizxPackage } from '@quizora/quizx-core';
import type { MediaAsset, Quiz } from '@quizora/quiz-schema';
import { useEditorStore } from './app/editor-store';
import { DashboardPage } from './pages/DashboardPage';
import { QuestionLibraryPage } from './pages/QuestionLibraryPage';

function makeTestPackage(quiz: Quiz, assets: Map<string, Uint8Array>): QuizxPackage {
  return {
    manifest: {
      format: 'quizora-quizx',
      formatVersion: '1.0',
      packageId: uuidv4(),
      title: quiz.title,
      createdAt: quiz.createdAt,
      exportedAt: quiz.updatedAt,
      engineVersion: '1.0.0',
      minimumViewerVersion: '1.0.0',
      contentFile: 'quiz.json',
      questionCount: quiz.questions.length,
      hasMedia: quiz.mediaAssets.length > 0,
    },
    quiz,
    assets,
  };
}

describe('Studio quiz-repository & editor-store', () => {
  beforeEach(async () => {
    await db.quizzes.clear();
    await db.mediaAssets.clear();
    useEditorStore.getState().unloadQuiz();
  });

  it('creates, saves, retrieves, and exports/imports a .quizx package', async () => {
    const quiz = createNewQuiz('Physics 101', 'Dr. Ali');
    const q1 = createQuestion('multiple_choice', 0);
    if (q1.type === 'multiple_choice') {
      q1.text = 'What is the unit of force?';
      q1.options[0].text = 'Newton';
      q1.options[1].text = 'Joule';
      q1.correctAnswerId = q1.options[0].id;
    }
    quiz.questions.push(q1);

    await saveQuiz(quiz, false);
    const loaded = await getQuiz(quiz.id);
    expect(loaded?.title).toBe('Physics 101');

    const buffer = await exportQuizPackage(quiz);
    const { package: pkg, validation } = await readQuizxPackage(buffer);
    expect(validation.valid).toBe(true);
    expect(pkg.quiz.questions).toHaveLength(1);

    const imported = await saveImportedPackage(pkg);
    expect(imported.id).not.toBe(quiz.id); // Assigns new ID on collision
    const all = await getAllQuizzes();
    expect(all).toHaveLength(2);
  });

  it('supports undo, redo, move, and duplicate in editor store', () => {
    const quiz = createNewQuiz('Undo Test');
    const store = useEditorStore.getState();
    store.loadQuiz(quiz);

    const q1 = createQuestion('true_false', 0);
    q1.text = 'First question';
    const q2 = createQuestion('true_false', 1);
    q2.text = 'Second question';

    store.addQuestion(q1);
    store.addQuestion(q2);
    expect(useEditorStore.getState().quiz?.questions).toHaveLength(2);

    store.moveQuestion(q2.id, 'up');
    expect(useEditorStore.getState().quiz?.questions[0].text).toBe('Second question');

    store.undo();
    expect(useEditorStore.getState().quiz?.questions[0].text).toBe('First question');

    store.redo();
    expect(useEditorStore.getState().quiz?.questions[0].text).toBe('Second question');

    store.duplicateQuestion(q2.id);
    expect(useEditorStore.getState().quiz?.questions).toHaveLength(3);
  });

  it('renders DashboardPage cleanly with empty state', async () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(await screen.findByText('No quizzes yet')).toBeInTheDocument();
  });

  it('preserves first quiz media when re-importing the same .quizx package twice and deleting the second quiz', async () => {
    const mediaId = uuidv4();
    const assetPath = `assets/images/${mediaId}_flag.png`;
    const asset: MediaAsset = {
      id: mediaId,
      type: 'image',
      path: assetPath,
      mimeType: 'image/png',
      sizeBytes: 4,
      originalFilename: 'flag.png',
    };
    const bytes = new Uint8Array([1, 2, 3, 4]);

    const sourceQuiz = createNewQuiz('Geography', 'Teacher');
    sourceQuiz.coverMediaId = mediaId;
    sourceQuiz.mediaAssets = [asset];
    const q1 = createQuestion('image_question', 0);
    if (q1.type === 'image_question') {
      q1.text = 'Which country?';
      q1.mediaId = mediaId;
      q1.options[0].text = 'Japan';
      q1.options[1].text = 'Brazil';
      q1.correctAnswerId = q1.options[0].id;
    }
    sourceQuiz.questions.push(q1);

    const pkg = makeTestPackage(sourceQuiz, new Map([[assetPath, bytes]]));

    const first = await saveImportedPackage(pkg);
    const second = await saveImportedPackage(pkg);

    expect(first.id).toBe(sourceQuiz.id);
    expect(second.id).not.toBe(first.id);
    expect(second.mediaAssets[0].id).not.toBe(first.mediaAssets[0].id);
    expect(second.coverMediaId).toBe(second.mediaAssets[0].id);
    expect(second.questions[0].mediaId).toBe(second.mediaAssets[0].id);
    expect(second.questions[0].id).not.toBe(first.questions[0].id);

    await deleteQuiz(second.id);

    const firstStillExists = await getQuiz(first.id);
    expect(firstStillExists).not.toBeNull();
    const firstMedia = await getMediaRecord(mediaId);
    expect(firstMedia).toBeDefined();
    expect(firstMedia?.quizId).toBe(first.id);
    if (!firstMedia) throw new Error('Expected firstMedia to be defined');
    expect(new Uint8Array(firstMedia.data)).toEqual(bytes);
  });

  it('remaps colliding mediaAsset.ids when importing two different quiz.id packages with identical mediaAsset.id', async () => {
    const sharedMediaId = uuidv4();
    const pathA = `assets/images/${sharedMediaId}_a.png`;
    const pathB = `assets/images/${sharedMediaId}_b.png`;
    const bytesA = new Uint8Array([10, 20, 30]);
    const bytesB = new Uint8Array([40, 50, 60, 70]);

    const quizA = createNewQuiz('Quiz A');
    quizA.coverMediaId = sharedMediaId;
    quizA.mediaAssets = [
      {
        id: sharedMediaId,
        type: 'image',
        path: pathA,
        mimeType: 'image/png',
        sizeBytes: bytesA.byteLength,
        originalFilename: 'a.png',
      },
    ];
    const qA = createQuestion('multiple_choice', 0);
    if (qA.type === 'multiple_choice') {
      qA.text = 'Question A';
      qA.mediaId = sharedMediaId;
      qA.options[0].text = 'Yes';
      qA.options[0].mediaId = sharedMediaId;
      qA.options[1].text = 'No';
      qA.correctAnswerId = qA.options[0].id;
    }
    quizA.questions.push(qA);

    const quizB = createNewQuiz('Quiz B');
    quizB.coverMediaId = sharedMediaId;
    quizB.mediaAssets = [
      {
        id: sharedMediaId,
        type: 'image',
        path: pathB,
        mimeType: 'image/png',
        sizeBytes: bytesB.byteLength,
        originalFilename: 'b.png',
      },
    ];
    const qB = createQuestion('multiple_choice', 0);
    if (qB.type === 'multiple_choice') {
      qB.text = 'Question B';
      qB.mediaId = sharedMediaId;
      qB.options[0].text = 'True';
      qB.options[0].mediaId = sharedMediaId;
      qB.options[1].text = 'False';
      qB.correctAnswerId = qB.options[0].id;
    }
    quizB.questions.push(qB);

    const pkgA = makeTestPackage(quizA, new Map([[pathA, bytesA]]));
    const pkgB = makeTestPackage(quizB, new Map([[pathB, bytesB]]));

    const importedA = await saveImportedPackage(pkgA);
    const importedB = await saveImportedPackage(pkgB);

    expect(importedA.id).toBe(quizA.id);
    expect(importedB.id).toBe(quizB.id);

    const mediaIdA = importedA.mediaAssets[0].id;
    const mediaIdB = importedB.mediaAssets[0].id;
    expect(mediaIdA).toBe(sharedMediaId);
    expect(mediaIdB).not.toBe(sharedMediaId);

    expect(importedB.coverMediaId).toBe(mediaIdB);
    expect(importedB.questions[0].mediaId).toBe(mediaIdB);
    if (importedB.questions[0].type === 'multiple_choice') {
      expect(importedB.questions[0].options[0].mediaId).toBe(mediaIdB);
    }

    const recA = await getMediaRecord(mediaIdA);
    const recB = await getMediaRecord(mediaIdB);
    expect(recA?.quizId).toBe(quizA.id);
    if (!recA) throw new Error('Expected recA to be defined');
    expect(new Uint8Array(recA.data)).toEqual(bytesA);
    expect(recB?.quizId).toBe(quizB.id);
    if (!recB) throw new Error('Expected recB to be defined');
    expect(new Uint8Array(recB.data)).toEqual(bytesB);
  });

  it('clones media asset and updates targetQuiz.mediaAssets when copying a media-backed question across quizzes in Question Library', async () => {
    const mediaId = uuidv4();
    const asset: MediaAsset = {
      id: mediaId,
      type: 'image',
      path: `assets/images/${mediaId}_diagram.png`,
      mimeType: 'image/png',
      sizeBytes: 3,
      originalFilename: 'diagram.png',
    };
    const bytes = new Uint8Array([7, 8, 9]);

    const sourceQuiz = createNewQuiz('Source Quiz');
    sourceQuiz.mediaAssets = [asset];
    const sourceQ = createQuestion('image_question', 0);
    if (sourceQ.type === 'image_question') {
      sourceQ.text = 'Identify this diagram';
      sourceQ.mediaId = mediaId;
      sourceQ.options[0].text = 'Cell';
      sourceQ.options[1].text = 'Atom';
      sourceQ.correctAnswerId = sourceQ.options[0].id;
    }
    sourceQuiz.questions.push(sourceQ);
    await storeImportedMediaAsset(sourceQuiz.id, asset, bytes);
    await saveQuiz(sourceQuiz, true);

    const targetQuiz = createNewQuiz('Target Quiz');
    await saveQuiz(targetQuiz, true);

    render(
      <MemoryRouter>
        <QuestionLibraryPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Identify this diagram')).toBeInTheDocument();

    const targetSelect = screen.getByLabelText('Target quiz for copying');
    fireEvent.change(targetSelect, { target: { value: targetQuiz.id } });

    const copyBtn = screen.getByRole('button', { name: /Copy to quiz/i });
    fireEvent.click(copyBtn);

    await waitFor(async () => {
      const updatedTarget = await getQuiz(targetQuiz.id);
      expect(updatedTarget?.questions).toHaveLength(1);
    });

    const updatedTarget = await getQuiz(targetQuiz.id);
    expect(updatedTarget).not.toBeNull();
    if (!updatedTarget) throw new Error('Expected updatedTarget to be defined');
    const copiedQuestion = updatedTarget.questions[0];
    expect(copiedQuestion.id).not.toBe(sourceQ.id);
    expect(copiedQuestion.mediaId).toBeDefined();
    expect(copiedQuestion.mediaId).not.toBe(mediaId);

    expect(updatedTarget.mediaAssets).toHaveLength(1);
    expect(updatedTarget.mediaAssets[0].id).toBe(copiedQuestion.mediaId);

    const targetMediaRecords = await getMediaRecordsForQuiz(targetQuiz.id);
    expect(targetMediaRecords).toHaveLength(1);
    expect(targetMediaRecords[0].id).toBe(copiedQuestion.mediaId);
    expect(new Uint8Array(targetMediaRecords[0].data)).toEqual(bytes);

    // Deleting source quiz should not affect target quiz's cloned media
    await deleteQuiz(sourceQuiz.id);
    if (!copiedQuestion.mediaId) throw new Error('Expected copiedQuestion.mediaId to be defined');
    const remainingTargetMedia = await getMediaRecord(copiedQuestion.mediaId);
    expect(remainingTargetMedia).toBeDefined();
  });
});

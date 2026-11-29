import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { db } from './services/database';
import {
  createNewQuiz,
  saveQuiz,
  getQuiz,
  getAllQuizzes,
  createQuestion,
  exportQuizPackage,
  saveImportedPackage,
} from './services/quiz-repository';
import { readQuizxPackage } from '@quizora/quizx-core';
import { useEditorStore } from './app/editor-store';
import { DashboardPage } from './pages/DashboardPage';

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
});

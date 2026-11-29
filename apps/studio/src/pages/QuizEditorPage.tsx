import { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getQuiz, createNewQuiz, saveQuiz } from '../services/quiz-repository';
import { useEditorStore } from '../app/editor-store';
import { EditorLayout } from '../components/editor/EditorLayout';

export function QuizEditorPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const navigate = useNavigate();
  const { loadQuiz, unloadQuiz } = useEditorStore();

  useEffect(() => {
    async function init() {
      if (quizId) {
        const quiz = await getQuiz(quizId);
        if (quiz) {
          loadQuiz(quiz);
        } else {
          // Quiz not found — redirect
          navigate('/', { replace: true });
        }
      } else {
        // New quiz
        const quiz = createNewQuiz();
        await saveQuiz(quiz, true);
        navigate(`/quizzes/${quiz.id}/edit`, { replace: true });
      }
    }
    void init();

    return () => unloadQuiz();
  }, [quizId, loadQuiz, unloadQuiz, navigate]);

  return <EditorLayout />;
}

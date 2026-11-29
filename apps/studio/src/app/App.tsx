import { useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout';
import { DashboardPage } from '../pages/DashboardPage';
import { MyQuizzesPage } from '../pages/MyQuizzesPage';
import { QuestionLibraryPage } from '../pages/QuestionLibraryPage';
import { MediaLibraryPage } from '../pages/MediaLibraryPage';
import { QuizEditorPage } from '../pages/QuizEditorPage';
import { SettingsPage } from '../pages/SettingsPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { useI18nStore } from './i18n-store';

/**
 * We use HashRouter to enable SPA routing on GitHub Pages without
 * a server-side redirect. All routes are under the hash portion of the URL.
 */
export default function App() {
  const initLocale = useI18nStore((s) => s.initLocale);

  useEffect(() => {
    void initLocale();
  }, [initLocale]);

  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="quizzes" element={<MyQuizzesPage />} />
          <Route path="question-library" element={<QuestionLibraryPage />} />
          <Route path="media-library" element={<MediaLibraryPage />} />
          <Route path="quizzes/new" element={<QuizEditorPage />} />
          <Route path="quizzes/:quizId/edit" element={<QuizEditorPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="404" element={<NotFoundPage />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

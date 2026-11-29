import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  BookOpen,
  Library,
  Image as ImageIcon,
  Settings,
  Plus,
} from 'lucide-react';
import { QuizoraLogo } from '@quizora/ui';
import { createNewQuiz, saveQuiz } from '../../services/quiz-repository';
import { useI18nStore } from '../../app/i18n-store';
import styles from './Sidebar.module.css';

export function Sidebar() {
  const navigate = useNavigate();
  const { t } = useI18nStore();

  const NAV_ITEMS = [
    { to: '/', icon: LayoutDashboard, label: t.nav.dashboard, end: true },
    { to: '/quizzes', icon: BookOpen, label: t.nav.myQuizzes },
    { to: '/question-library', icon: Library, label: t.nav.questionLibrary },
    { to: '/media-library', icon: ImageIcon, label: t.nav.mediaLibrary },
  ];

  const handleCreateQuiz = async () => {
    const quiz = createNewQuiz();
    await saveQuiz(quiz, true);
    navigate(`/quizzes/${quiz.id}/edit`);
  };

  return (
    <div className={styles.sidebar}>
      {/* Logo */}
      <NavLink to="/" className={styles.logo} style={{ paddingBottom: 'var(--space-5)' }}>
        <QuizoraLogo variant="primary" surface="light" productLabel={t.common.studio} size={32} />
      </NavLink>

      {/* Create button */}
      <div style={{ padding: '0 var(--space-3)', marginBottom: 'var(--space-4)' }}>
        <button
          onClick={() => void handleCreateQuiz()}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--space-2)',
            width: '100%',
            padding: 'var(--space-2) var(--space-3)',
            background: 'var(--color-primary)',
            color: 'white',
            border: 'none',
            borderRadius: 'var(--radius-md)',
            fontSize: 'var(--font-size-sm)',
            fontWeight: 'var(--font-weight-semibold)',
            cursor: 'pointer',
            transition: 'background var(--transition-fast)',
          }}
          onMouseOver={(e) => (e.currentTarget.style.background = 'var(--color-primary-hover)')}
          onMouseOut={(e) => (e.currentTarget.style.background = 'var(--color-primary)')}
        >
          <Plus size={16} />
          {t.nav.newQuiz}
        </button>
      </div>

      {/* Navigation */}
      <nav className={styles.nav} aria-label="Main navigation">
        {NAV_ITEMS.map(({ to, icon: Icon, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.active : ''}`
            }
          >
            <Icon size={18} className={styles.navIcon} />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className={styles.divider} />

      {/* Footer links */}
      <div className={styles.footer}>
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `${styles.footerButton} ${isActive ? styles.active : ''}`
          }
        >
          <Settings size={16} />
          {t.nav.settings}
        </NavLink>
      </div>
    </div>
  );
}

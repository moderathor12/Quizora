import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, BookOpen, FileEdit, Sparkles } from 'lucide-react';
import {
  createNewQuiz,
  saveQuiz,
  getAllQuizzes,
  getQuizCount,
} from '../services/quiz-repository';
import type { QuizRecord } from '../services/database';
import { QuizCard } from '../components/quiz/QuizCard';
import styles from './DashboardPage.module.css';

export function DashboardPage() {
  const navigate = useNavigate();
  const [recentQuizzes, setRecentQuizzes] = useState<QuizRecord[]>([]);
  const [counts, setCounts] = useState({ total: 0, drafts: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [all, stats] = await Promise.all([getAllQuizzes(), getQuizCount()]);
        setRecentQuizzes(all.slice(0, 6));
        setCounts(stats);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  const handleCreate = async () => {
    const quiz = createNewQuiz();
    await saveQuiz(quiz, true);
    navigate(`/quizzes/${quiz.id}/edit`);
  };

  const handleImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.quizx';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      navigate('/quizzes', { state: { importFile: file } });
    };
    input.click();
  };

  return (
    <div className={styles.page}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div>
            <h1 className={styles.heading}>Dashboard</h1>
            <p className={styles.subheading}>Welcome to Quizora Studio. Create. Export. Play.</p>
          </div>
          <button className={styles.createButton} onClick={handleCreate}>
            <Plus size={18} />
            New Quiz
          </button>
        </div>
      </header>

      {/* Stats */}
      <div className={styles.stats}>
        <div className={styles.statCard}>
          <BookOpen size={20} className={styles.statIcon} />
          <span className={styles.statLabel}>Total Quizzes</span>
          <span className={styles.statValue}>{loading ? '—' : counts.total}</span>
        </div>
        <div className={styles.statCard}>
          <FileEdit size={20} className={styles.statIcon} />
          <span className={styles.statLabel}>Drafts</span>
          <span className={styles.statValue}>{loading ? '—' : counts.drafts}</span>
        </div>
        <div className={styles.statCard}>
          <Sparkles size={20} className={styles.statIcon} />
          <span className={styles.statLabel}>Ready to Export</span>
          <span className={styles.statValue}>
            {loading ? '—' : counts.total - counts.drafts}
          </span>
        </div>
      </div>

      {/* Quick actions */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Quick actions</h2>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
          <ActionTile
            icon={<Plus size={20} />}
            title="Create Quiz"
            description="Start from scratch"
            onClick={handleCreate}
            primary
          />
          <ActionTile
            icon={<BookOpen size={20} />}
            title="Import .quizx"
            description="Open an existing package"
            onClick={handleImport}
          />
        </div>
      </div>

      {/* Recent Quizzes */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Recent quizzes</h2>
          <Link to="/quizzes" className={styles.sectionLink}>
            View all →
          </Link>
        </div>

        {loading ? (
          <div className={styles.quizGrid}>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className={`${styles.skeleton} ${styles.skeletonCard}`} />
            ))}
          </div>
        ) : recentQuizzes.length === 0 ? (
          <div className={styles.emptyState}>
            <BookOpen size={48} className={styles.emptyIcon} />
            <p className={styles.emptyTitle}>No quizzes yet</p>
            <p className={styles.emptyDescription}>
              Create your first quiz and export it as a .quizx file for offline play.
            </p>
            <button className={styles.createButton} onClick={handleCreate}>
              <Plus size={16} />
              Create your first quiz
            </button>
          </div>
        ) : (
          <div className={styles.quizGrid}>
            {recentQuizzes.map((record) => (
              <QuizCard
                key={record.id}
                record={record}
                onEdit={() => navigate(`/quizzes/${record.id}/edit`)}
                onDelete={() => {
                  setRecentQuizzes((prev) => prev.filter((r) => r.id !== record.id));
                  setCounts((c) => ({ ...c, total: c.total - 1 }));
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Action tile ───────────────────────────────────────────────────────────────

interface ActionTileProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
  primary?: boolean;
}

function ActionTile({ icon, title, description, onClick, primary }: ActionTileProps) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--space-3)',
        padding: 'var(--space-4) var(--space-5)',
        background: primary ? 'var(--color-primary-subtle)' : 'var(--color-surface)',
        border: `1px solid ${primary ? 'var(--color-primary-muted)' : 'var(--color-border)'}`,
        borderRadius: 'var(--radius-lg)',
        cursor: 'pointer',
        textAlign: 'left',
        transition: 'box-shadow var(--transition-fast), border-color var(--transition-fast)',
        minWidth: '200px',
      }}
      onMouseOver={(e) => {
        e.currentTarget.style.boxShadow = 'var(--shadow-sm)';
        e.currentTarget.style.borderColor = primary
          ? 'var(--color-primary)'
          : 'var(--color-border-strong)';
      }}
      onMouseOut={(e) => {
        e.currentTarget.style.boxShadow = 'none';
        e.currentTarget.style.borderColor = primary
          ? 'var(--color-primary-muted)'
          : 'var(--color-border)';
      }}
    >
      <span style={{ color: 'var(--color-primary)', flexShrink: 0 }}>{icon}</span>
      <span>
        <span
          style={{
            display: 'block',
            fontWeight: 'var(--font-weight-semibold)',
            fontSize: 'var(--font-size-sm)',
            color: 'var(--color-text-primary)',
          }}
        >
          {title}
        </span>
        <span
          style={{
            display: 'block',
            fontSize: 'var(--font-size-xs)',
            color: 'var(--color-text-secondary)',
            marginTop: '2px',
          }}
        >
          {description}
        </span>
      </span>
    </button>
  );
}

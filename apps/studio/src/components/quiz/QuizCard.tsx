import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, MoreVertical, Edit2, Copy, Trash2, Download, Clock } from 'lucide-react';
import type { QuizRecord } from '../../services/database';
import { deleteQuiz, duplicateQuiz, exportQuizPackage } from '../../services/quiz-repository';
import styles from './QuizCard.module.css';

interface QuizCardProps {
  record: QuizRecord;
  onEdit?: () => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
}

export function QuizCard({ record, onEdit, onDelete, onDuplicate }: QuizCardProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { quiz } = record;

  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const handleEdit = () => {
    setMenuOpen(false);
    onEdit?.();
    navigate(`/quizzes/${quiz.id}/edit`);
  };

  const handleDuplicate = async () => {
    setMenuOpen(false);
    try {
      await duplicateQuiz(quiz.id);
      onDuplicate?.();
    } catch (err) {
      console.error('Failed to duplicate quiz:', err);
    }
  };

  const handleDelete = async () => {
    setMenuOpen(false);
    if (!window.confirm(`Delete "${quiz.title}"? This cannot be undone.`)) return;
    try {
      await deleteQuiz(quiz.id);
      onDelete?.();
    } catch (err) {
      console.error('Failed to delete quiz:', err);
    }
  };

  const handleExport = async () => {
    setMenuOpen(false);
    try {
      const buffer = await exportQuizPackage(quiz);
      const blob = new Blob([buffer], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${quiz.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.quizx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(`Export failed:\n${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const updatedAt = new Date(quiz.updatedAt);
  const timeAgo = getTimeAgo(updatedAt);

  return (
    <div
      className={styles.card}
      onClick={handleEdit}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && handleEdit()}
      aria-label={`Edit quiz: ${quiz.title}`}
    >
      <div className={styles.cover}>
        <BookOpen size={40} className={styles.coverIcon} />
      </div>

      <div className={styles.body}>
        <div className={styles.titleRow}>
          <h3 className={styles.title}>{quiz.title || 'Untitled Quiz'}</h3>

          <div ref={menuRef} style={{ position: 'relative' }}>
            <button
              className={styles.menuButton}
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((v) => !v);
              }}
              aria-label="Quiz options"
              aria-haspopup="true"
              aria-expanded={menuOpen}
            >
              <MoreVertical size={16} />
            </button>

            {menuOpen && (
              <div className={styles.contextMenu} role="menu" onClick={(e) => e.stopPropagation()}>
                <button className={styles.contextMenuItem} onClick={handleEdit} role="menuitem">
                  <Edit2 size={14} /> Edit
                </button>
                <button
                  className={styles.contextMenuItem}
                  onClick={handleDuplicate}
                  role="menuitem"
                >
                  <Copy size={14} /> Duplicate
                </button>
                <button
                  className={styles.contextMenuItem}
                  onClick={() => void handleExport()}
                  role="menuitem"
                >
                  <Download size={14} /> Export .quizx
                </button>
                <div className={styles.contextMenuDivider} />
                <button
                  className={`${styles.contextMenuItem} ${styles.contextMenuItemDanger}`}
                  onClick={() => void handleDelete()}
                  role="menuitem"
                >
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            )}
          </div>
        </div>

        <div className={styles.meta}>
          <span className={styles.metaItem}>
            <BookOpen size={12} />
            {quiz.questions.length} {quiz.questions.length === 1 ? 'question' : 'questions'}
          </span>
          <span className={styles.metaItem}>
            <Clock size={12} />
            {timeAgo}
          </span>
        </div>

        <span
          className={`${styles.statusBadge} ${
            record.isDraft ? styles.statusDraft : styles.statusReady
          }`}
        >
          {record.isDraft ? 'Draft' : 'Ready'}
        </span>
      </div>
    </div>
  );
}

function getTimeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString();
}

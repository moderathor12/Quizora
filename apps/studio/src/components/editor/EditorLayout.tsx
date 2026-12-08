import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Eye,
  Download,
  CheckSquare,
  ToggleLeft,
  List,
  Image,
  AlignLeft,
  GitMerge,
  ListChecks,
  SlidersHorizontal,
  Undo2,
  Redo2,
  ArrowUp,
  ArrowDown,
  Copy,
  Save,
} from 'lucide-react';
import { useEditorStore } from '../../app/editor-store';
import { createQuestion, exportQuizPackage } from '../../services/quiz-repository';
import type { Question } from '@quizora/quiz-schema';
import { QuestionEditor } from './QuestionEditor';
import { QuestionSettings } from './QuestionSettings';
import { QuizSettingsPanel } from './QuizSettingsPanel';
import { QuizPreviewModal } from './QuizPreviewModal';
import styles from './EditorLayout.module.css';

const QUESTION_TYPES: { type: Question['type']; label: string; icon: React.ElementType }[] = [
  { type: 'multiple_choice', label: 'Multiple Choice', icon: CheckSquare },
  { type: 'true_false', label: 'True / False', icon: ToggleLeft },
  { type: 'multiple_select', label: 'Multiple Select', icon: ListChecks },
  { type: 'image_question', label: 'Image Question', icon: Image },
  { type: 'fill_in_the_blank', label: 'Fill in the Blank', icon: AlignLeft },
  { type: 'matching_pairs', label: 'Matching Pairs', icon: GitMerge },
];

const TYPE_SHORT: Record<Question['type'], string> = {
  multiple_choice: 'MC',
  true_false: 'T/F',
  multiple_select: 'MS',
  image_question: 'IMG',
  fill_in_the_blank: 'FIB',
  matching_pairs: 'MP',
};

export function EditorLayout() {
  const {
    quiz,
    selectedQuestionId,
    isDirty,
    isSaving,
    saveError,
    lastSavedAt,
    past,
    future,
    addQuestion,
    selectQuestion,
    updateQuizMeta,
    moveQuestion,
    duplicateQuestion,
    undo,
    redo,
    saveNow,
  } = useEditorStore();

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [addMenuOpen]);

  // Keyboard shortcuts: Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo, Ctrl+S explicit save
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveNow();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (
          document.activeElement?.tagName === 'INPUT' ||
          document.activeElement?.tagName === 'TEXTAREA'
        ) {
          return;
        }
        e.preventDefault();
        undo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        if (
          document.activeElement?.tagName === 'INPUT' ||
          document.activeElement?.tagName === 'TEXTAREA'
        ) {
          return;
        }
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [saveNow, undo, redo]);

  if (!quiz) {
    return (
      <div className={styles.emptyEditor}>
        <p>Loading editor…</p>
      </div>
    );
  }

  const selectedQuestion = quiz.questions.find((q) => q.id === selectedQuestionId);

  const handleAddQuestion = (type: Question['type']) => {
    setAddMenuOpen(false);
    const question = createQuestion(type, quiz.questions.length, {
      points: quiz.settings.defaultPoints,
      timeLimitSeconds: quiz.settings.defaultTimeLimitSeconds,
    });
    addQuestion(question);
  };

  const handleExport = async () => {
    setExportError(null);
    try {
      await saveNow();
      const buffer = await exportQuizPackage(quiz);
      const blob = new Blob([buffer], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${quiz.title.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'quiz'}.quizx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
    }
  };

  const saveStatusText = isSaving
    ? 'Saving…'
    : saveError
      ? `Save error: ${saveError}`
      : isDirty
        ? 'Unsaved changes'
        : lastSavedAt
          ? `Saved ${lastSavedAt.toLocaleTimeString()}`
          : '';

  return (
    <>
      <div className={styles.editor}>
        {/* Top bar */}
        <header className={styles.topBar}>
          <Link to="/" className={styles.backButton}>
            <ArrowLeft size={16} />
            Back
          </Link>

          <input
            className={styles.titleInput}
            value={quiz.title}
            placeholder="Quiz title…"
            onChange={(e) => updateQuizMeta({ title: e.target.value })}
            aria-label="Quiz title"
          />

          <span
            className={`${styles.saveStatus} ${
              isSaving ? styles.saveStatusSaving : saveError ? styles.saveStatusError : ''
            }`}
          >
            {saveStatusText}
          </span>

          <div className={styles.topBarActions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={undo}
              disabled={past.length === 0}
              title="Undo"
              aria-label="Undo"
              style={{ padding: 'var(--space-2)' }}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={redo}
              disabled={future.length === 0}
              title="Redo"
              aria-label="Redo"
              style={{ padding: 'var(--space-2)' }}
            >
              <Redo2 size={15} />
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => void saveNow()}
              title="Save now (Ctrl+S)"
            >
              <Save size={15} /> Save
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => setSettingsOpen(true)}
            >
              <SlidersHorizontal size={15} /> Settings
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => setPreviewOpen(true)}
            >
              <Eye size={15} /> Preview
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void handleExport()}
            >
              <Download size={15} /> Export .quizx
            </button>
          </div>
        </header>

        {/* Left: Question list */}
        <aside className={styles.questionList}>
          <div className={styles.questionListHeader}>
            <span className={styles.questionListTitle}>Questions ({quiz.questions.length})</span>
            <div ref={addMenuRef} style={{ position: 'relative' }}>
              <button
                className={styles.addQuestionButton}
                onClick={() => setAddMenuOpen((v) => !v)}
                aria-label="Add question"
              >
                <Plus size={12} /> Add
              </button>
              {addMenuOpen && (
                <div className={styles.addQuestionMenu}>
                  {QUESTION_TYPES.map(({ type, label, icon: Icon }) => (
                    <button
                      key={type}
                      className={styles.addQuestionMenuItem}
                      onClick={() => handleAddQuestion(type)}
                    >
                      <Icon size={15} className={styles.addQuestionMenuItemIcon} />
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className={styles.questionItems}>
            {quiz.questions.length === 0 && (
              <div
                style={{
                  padding: 'var(--space-6)',
                  textAlign: 'center',
                  color: 'var(--color-text-tertiary)',
                  fontSize: 'var(--font-size-sm)',
                }}
              >
                <List size={24} style={{ margin: '0 auto var(--space-2)', opacity: 0.4 }} />
                No questions yet.
                <br />
                Click &quot;Add&quot; to get started.
              </div>
            )}
            {quiz.questions.map((q, index) => (
              <div
                key={q.id}
                className={`${styles.questionItem} ${
                  selectedQuestionId === q.id ? styles.selected : ''
                }`}
                onClick={() => selectQuestion(q.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && selectQuestion(q.id)}
                aria-label={`Question ${index + 1}: ${q.text || 'Untitled'}`}
                aria-selected={selectedQuestionId === q.id}
              >
                <span className={styles.questionNumber}>{index + 1}</span>
                <span className={styles.questionItemText}>
                  {q.text || <em style={{ opacity: 0.5 }}>Untitled question</em>}
                </span>
                <span className={styles.questionTypeBadge}>{TYPE_SHORT[q.type]}</span>

                <div style={{ display: 'flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    title="Move up"
                    aria-label="Move question up"
                    disabled={index === 0}
                    onClick={() => moveQuestion(q.id, 'up')}
                    style={miniActionBtn}
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    title="Move down"
                    aria-label="Move question down"
                    disabled={index === quiz.questions.length - 1}
                    onClick={() => moveQuestion(q.id, 'down')}
                    style={miniActionBtn}
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    title="Duplicate"
                    aria-label="Duplicate question"
                    onClick={() => duplicateQuestion(q.id)}
                    style={miniActionBtn}
                  >
                    <Copy size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Main editor */}
        <main className={styles.mainArea}>
          {exportError && (
            <div
              role="alert"
              style={{
                padding: 'var(--space-3) var(--space-4)',
                background: 'var(--color-error-bg)',
                border: '1px solid var(--color-error-border)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--color-error)',
                fontSize: 'var(--font-size-sm)',
                whiteSpace: 'pre-line',
              }}
            >
              <strong>Cannot export .quizx yet:</strong>
              <div>{exportError}</div>
            </div>
          )}

          {selectedQuestion ? (
            <QuestionEditor
              quizId={quiz.id}
              question={selectedQuestion}
              questionIndex={quiz.questions.findIndex((q) => q.id === selectedQuestion.id)}
            />
          ) : (
            <div className={styles.emptyEditor}>
              <Plus size={40} style={{ opacity: 0.2 }} />
              <p className={styles.emptyEditorTitle}>No question selected</p>
              <p>Add a question from the left panel to get started.</p>
            </div>
          )}
        </main>

        {/* Right: Settings */}
        <aside className={styles.settingsPanel}>
          {selectedQuestion ? (
            <QuestionSettings question={selectedQuestion} />
          ) : (
            <div style={{ color: 'var(--color-text-tertiary)', fontSize: 'var(--font-size-sm)' }}>
              Select a question to see its settings.
            </div>
          )}
        </aside>
      </div>

      <QuizSettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <QuizPreviewModal quiz={quiz} open={previewOpen} onClose={() => setPreviewOpen(false)} />
    </>
  );
}

const miniActionBtn: React.CSSProperties = {
  border: 'none',
  background: 'none',
  padding: 2,
  color: 'var(--color-text-tertiary)',
  display: 'inline-flex',
  alignItems: 'center',
  borderRadius: 4,
};

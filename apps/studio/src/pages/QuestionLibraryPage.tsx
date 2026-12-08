import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Library, CopyPlus } from 'lucide-react';
import type { Question } from '@quizora/quiz-schema';
import { getAllQuizzes, copyQuestionToQuiz } from '../services/quiz-repository';
import type { QuizRecord } from '../services/database';
import { useI18nStore } from '../app/i18n-store';

interface QuestionEntry {
  quizId: string;
  quizTitle: string;
  question: Question;
}

export function QuestionLibraryPage() {
  const navigate = useNavigate();
  const { t } = useI18nStore();
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [targetQuizId, setTargetQuizId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const all = await getAllQuizzes();
        setQuizzes(all);
        if (all[0]) setTargetQuizId(all[0].id);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  const entries: QuestionEntry[] = quizzes.flatMap((r) =>
    r.quiz.questions.map((q) => ({
      quizId: r.id,
      quizTitle: r.quiz.title,
      question: q,
    }))
  );

  const filtered = entries.filter((entry) => {
    if (typeFilter !== 'all' && entry.question.type !== typeFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        entry.question.text.toLowerCase().includes(q) || entry.quizTitle.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCopyToQuiz = async (sourceQuizId: string, source: Question) => {
    if (!targetQuizId) return;
    const updatedQuiz = await copyQuestionToQuiz(sourceQuizId, source, targetQuizId);
    navigate(`/quizzes/${updatedQuiz.id}/edit`);
  };

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <div style={{ marginBottom: 'var(--space-6)' }}>
        <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 700 }}>
          {t.nav.questionLibrary}
        </h1>
        <p style={{ color: 'var(--color-text-secondary)', marginTop: 4 }}>
          Reuse questions across your local quizzes.
        </p>
      </div>

      {/* Filters */}
      <div
        style={{
          display: 'flex',
          gap: 'var(--space-3)',
          flexWrap: 'wrap',
          marginBottom: 'var(--space-5)',
        }}
      >
        <div style={{ flex: 1, minWidth: 220, position: 'relative' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--color-text-tertiary)',
            }}
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search questions…"
            style={{
              width: '100%',
              padding: '8px 12px 8px 36px',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--color-surface)',
              fontSize: 'var(--font-size-sm)',
            }}
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          style={selectStyle}
          aria-label="Filter by question type"
        >
          <option value="all">All types</option>
          <option value="multiple_choice">{t.questionTypes.multiple_choice}</option>
          <option value="true_false">{t.questionTypes.true_false}</option>
          <option value="multiple_select">{t.questionTypes.multiple_select}</option>
          <option value="image_question">{t.questionTypes.image_question}</option>
          <option value="fill_in_the_blank">{t.questionTypes.fill_in_the_blank}</option>
          <option value="matching_pairs">{t.questionTypes.matching_pairs}</option>
        </select>

        {quizzes.length > 0 && (
          <select
            value={targetQuizId}
            onChange={(e) => setTargetQuizId(e.target.value)}
            style={selectStyle}
            aria-label="Target quiz for copying"
          >
            {quizzes.map((q) => (
              <option key={q.id} value={q.id}>
                Insert into: {q.quiz.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <p style={{ color: 'var(--color-text-secondary)' }}>{t.common.loading}</p>
      ) : filtered.length === 0 ? (
        <div
          style={{
            padding: 'var(--space-16)',
            textAlign: 'center',
            background: 'var(--color-surface)',
            border: '2px dashed var(--color-border)',
            borderRadius: 'var(--radius-xl)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <Library size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
          <p>No questions found in your local library yet.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          {filtered.map((entry) => (
            <div
              key={`${entry.quizId}-${entry.question.id}`}
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--space-4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--space-4)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 'var(--font-size-xs)',
                    color: 'var(--color-text-secondary)',
                    marginBottom: 4,
                  }}
                >
                  <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                    {t.questionTypes[entry.question.type]}
                  </span>{' '}
                  • From {entry.quizTitle} • {entry.question.points} pts
                </div>
                <div style={{ fontWeight: 500, fontSize: 'var(--font-size-md)' }}>
                  {entry.question.text || <em>Untitled question</em>}
                </div>
              </div>

              <button
                type="button"
                disabled={!targetQuizId}
                onClick={() => void handleCopyToQuiz(entry.quizId, entry.question)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-background)',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: 500,
                  flexShrink: 0,
                }}
              >
                <CopyPlus size={15} /> Copy to quiz
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const selectStyle: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--color-surface)',
  fontSize: 'var(--font-size-sm)',
};

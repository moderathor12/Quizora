import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Plus, Search, Grid, List, Upload } from 'lucide-react';
import type { QuizxPackage, PackageValidationResult } from '@quizora/quizx-core';
import {
  getAllQuizzes,
  searchQuizzes,
  createNewQuiz,
  saveQuiz,
  parseQuizPackageFile,
  saveImportedPackage,
} from '../services/quiz-repository';
import type { QuizRecord } from '../services/database';
import { QuizCard } from '../components/quiz/QuizCard';
import { ImportPreviewModal } from '../components/quiz/ImportPreviewModal';
import { useI18nStore } from '../app/i18n-store';

export function MyQuizzesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useI18nStore();
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'title'>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [loading, setLoading] = useState(true);
  const [pendingImport, setPendingImport] = useState<{
    pkg: QuizxPackage | null;
    validation: PackageValidationResult | null;
  }>({ pkg: null, validation: null });

  async function load() {
    setLoading(true);
    try {
      const all = await getAllQuizzes();
      setQuizzes(all);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  // Handle file passed from Dashboard quick-action
  useEffect(() => {
    const file = (location.state as { importFile?: File } | null)?.importFile;
    if (file) {
      void handleParsedImportFile(file);
    }
  }, [location.state]);

  async function handleParsedImportFile(file: File) {
    try {
      const result = await parseQuizPackageFile(file);
      setPendingImport({ pkg: result.package, validation: result.validation });
    } catch (err) {
      alert(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const handleSearch = async (q: string) => {
    setSearchQuery(q);
    if (q.trim()) {
      const results = await searchQuizzes(q);
      setQuizzes(results);
    } else {
      const all = await getAllQuizzes();
      setQuizzes(all);
    }
  };

  const handleImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.quizx';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) void handleParsedImportFile(file);
    };
    input.click();
  };

  const handleConfirmImport = async () => {
    if (!pendingImport.pkg) return;
    await saveImportedPackage(pendingImport.pkg);
    setPendingImport({ pkg: null, validation: null });
    await load();
  };

  const handleCreate = async () => {
    const quiz = createNewQuiz();
    await saveQuiz(quiz, true);
    navigate(`/quizzes/${quiz.id}/edit`);
  };

  const sortedQuizzes = [...quizzes].sort((a, b) =>
    sortBy === 'title'
      ? a.quiz.title.localeCompare(b.quiz.title)
      : b.updatedAt.localeCompare(a.updatedAt)
  );

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 'var(--space-6)',
        }}
      >
        <div>
          <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 'var(--font-weight-bold)' }}>
            {t.nav.myQuizzes}
          </h1>
          <p style={{ color: 'var(--color-text-secondary)', marginTop: 'var(--space-1)' }}>
            {quizzes.length} {quizzes.length === 1 ? 'quiz' : 'quizzes'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button onClick={handleImport} style={secondaryBtnStyle}>
            <Upload size={16} /> Import .quizx
          </button>
          <button onClick={() => void handleCreate()} style={primaryBtnStyle}>
            <Plus size={16} /> {t.nav.newQuiz}
          </button>
        </div>
      </div>

      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          gap: 'var(--space-3)',
          marginBottom: 'var(--space-5)',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ flex: 1, position: 'relative', maxWidth: 400, minWidth: 200 }}>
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
            value={searchQuery}
            onChange={(e) => void handleSearch(e.target.value)}
            placeholder={t.common.search}
            style={{
              width: '100%',
              padding: 'var(--space-2) var(--space-3) var(--space-2) 36px',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              fontSize: 'var(--font-size-sm)',
              outline: 'none',
              background: 'var(--color-surface)',
            }}
          />
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'updated' | 'title')}
          aria-label="Sort quizzes"
          style={{
            padding: 'var(--space-2) var(--space-3)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            background: 'var(--color-surface)',
            fontSize: 'var(--font-size-sm)',
          }}
        >
          <option value="updated">Last modified</option>
          <option value="title">Title (A-Z)</option>
        </select>

        <div
          style={{
            display: 'flex',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
          }}
        >
          <button
            onClick={() => setViewMode('grid')}
            style={viewMode === 'grid' ? activeViewBtn : viewBtn}
            title="Grid view"
          >
            <Grid size={16} />
          </button>
          <button
            onClick={() => setViewMode('list')}
            style={viewMode === 'list' ? activeViewBtn : viewBtn}
            title="List view"
          >
            <List size={16} />
          </button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div
          style={{
            textAlign: 'center',
            color: 'var(--color-text-secondary)',
            padding: 'var(--space-16)',
          }}
        >
          {t.common.loading}
        </div>
      ) : sortedQuizzes.length === 0 ? (
        <EmptyState
          onCreate={() => void handleCreate()}
          onImport={handleImport}
          hasSearch={!!searchQuery}
        />
      ) : (
        <div
          style={
            viewMode === 'grid'
              ? {
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                  gap: 'var(--space-4)',
                }
              : { display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }
          }
        >
          {sortedQuizzes.map((record) => (
            <QuizCard
              key={record.id}
              record={record}
              onDelete={() => setQuizzes((prev) => prev.filter((r) => r.id !== record.id))}
              onDuplicate={() => void load()}
            />
          ))}
        </div>
      )}

      <ImportPreviewModal
        pkg={pendingImport.pkg}
        validation={pendingImport.validation}
        onConfirm={() => void handleConfirmImport()}
        onCancel={() => setPendingImport({ pkg: null, validation: null })}
      />
    </div>
  );
}

function EmptyState({
  onCreate,
  onImport,
  hasSearch,
}: {
  onCreate: () => void;
  onImport: () => void;
  hasSearch: boolean;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: 'var(--space-20)',
        gap: 'var(--space-4)',
        textAlign: 'center',
      }}
    >
      <p style={{ fontSize: 'var(--font-size-lg)', fontWeight: 'var(--font-weight-semibold)' }}>
        {hasSearch ? 'No quizzes match your search' : 'No quizzes yet'}
      </p>
      {!hasSearch && (
        <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
          <button onClick={onCreate} style={primaryBtnStyle}>
            <Plus size={16} /> Create Quiz
          </button>
          <button onClick={onImport} style={secondaryBtnStyle}>
            <Upload size={16} /> Import .quizx
          </button>
        </div>
      )}
    </div>
  );
}

const primaryBtnStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '8px 16px',
  background: 'var(--color-primary)',
  color: 'white',
  border: 'none',
  borderRadius: 'var(--radius-md)',
  fontSize: 'var(--font-size-sm)',
  fontWeight: 600,
  cursor: 'pointer',
};

const secondaryBtnStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '8px 16px',
  background: 'var(--color-surface)',
  color: 'var(--color-text-secondary)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-md)',
  fontSize: 'var(--font-size-sm)',
  fontWeight: 500,
  cursor: 'pointer',
};

const viewBtn: React.CSSProperties = {
  padding: '6px 10px',
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  color: 'var(--color-text-secondary)',
  display: 'flex',
  alignItems: 'center',
};

const activeViewBtn: React.CSSProperties = {
  ...viewBtn,
  background: 'var(--color-primary-subtle)',
  color: 'var(--color-primary)',
};

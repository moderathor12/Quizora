import { useEffect, useState } from 'react';
import { X, Clock, CheckCircle2, XCircle, ArrowRight, RotateCcw } from 'lucide-react';
import type { Quiz, Question } from '@quizora/quiz-schema';
import { validateAnswer } from '@quizora/game-core';
import { getQuizTheme } from '@quizora/shared-types';
import { createMediaPreviewUrl } from '../../services/media-service';

interface QuizPreviewModalProps {
  quiz: Quiz;
  open: boolean;
  onClose: () => void;
}

/**
 * Interactive quiz preview simulating Quizora Viewer presentation.
 * Does not modify the original quiz or save gameplay results.
 */
export function QuizPreviewModal({ quiz, open, onClose }: QuizPreviewModalProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [pairMap, setPairMap] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState(false);
  const [lastResult, setLastResult] = useState<{ isCorrect: boolean; points: number } | null>(null);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);

  const theme = getQuizTheme(quiz.settings.theme?.id);
  const question: Question | undefined = quiz.questions[currentIdx];

  // Reset on open
  useEffect(() => {
    if (!open) return;
    setCurrentIdx(0);
    setSelectedIds([]);
    setTextAnswer('');
    setPairMap({});
    setRevealed(false);
    setLastResult(null);
    setScore(0);
    setCorrectCount(0);
    setFinished(false);
  }, [open]);

  // Timer preview per question
  useEffect(() => {
    if (!open || finished || !question || revealed) return;
    const limit = question.timeLimitSeconds;
    setRemainingSeconds(limit);
    if (limit <= 0) return;

    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [open, currentIdx, finished, revealed, question]);

  // Load question media preview
  useEffect(() => {
    let active = true;
    let url: string | null = null;
    async function load() {
      if (!open || !question?.mediaId) {
        setMediaUrl(null);
        return;
      }
      url = await createMediaPreviewUrl(question.mediaId);
      if (active) setMediaUrl(url);
      else if (url) URL.revokeObjectURL(url);
    }
    void load();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, question?.mediaId]);

  if (!open) return null;

  const handleSubmit = () => {
    if (!question || revealed) return;
    const limitMs = question.timeLimitSeconds * 1000;
    const elapsedMs = Math.max(0, limitMs - remainingSeconds * 1000);

    const res = validateAnswer(
      question,
      { selectedIds, selectedText: textAnswer, pairMap },
      {
        timeLimitMs: limitMs,
        responseTimeMs: elapsedMs,
        timeBonusScoringEnabled: quiz.settings.timeBonusScoring,
      }
    );

    setRevealed(true);
    setLastResult({ isCorrect: res.isCorrect, points: res.pointsEarned });
    setScore((s) => s + res.pointsEarned);
    if (res.isCorrect) setCorrectCount((c) => c + 1);
  };

  const handleNext = () => {
    if (currentIdx + 1 >= quiz.questions.length) {
      setFinished(true);
      return;
    }
    setCurrentIdx((i) => i + 1);
    setSelectedIds([]);
    setTextAnswer('');
    setPairMap({});
    setRevealed(false);
    setLastResult(null);
  };

  const handleRestart = () => {
    setCurrentIdx(0);
    setSelectedIds([]);
    setTextAnswer('');
    setPairMap({});
    setRevealed(false);
    setLastResult(null);
    setScore(0);
    setCorrectCount(0);
    setFinished(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quiz Preview"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 'var(--z-modal)',
        background: theme.tokens.background,
        color: theme.tokens.textPrimary,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Preview Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 24px',
          background: theme.tokens.surface,
          borderBottom: `1px solid ${theme.tokens.border}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            style={{
              padding: '2px 10px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              background: theme.tokens.primary,
              color: '#FFFFFF',
            }}
          >
            PREVIEW MODE
          </span>
          <strong style={{ fontSize: 16 }}>{quiz.title}</strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ fontSize: 14, color: theme.tokens.textSecondary }}>
            Score: <strong style={{ color: theme.tokens.textPrimary }}>{score}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 14px',
              borderRadius: 8,
              border: `1px solid ${theme.tokens.border}`,
              background: theme.tokens.surface,
              color: theme.tokens.textPrimary,
              fontWeight: 500,
              fontSize: 13,
            }}
          >
            <X size={15} /> Exit Preview
          </button>
        </div>
      </div>

      {/* Main Preview Body */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 32,
        }}
      >
        {quiz.questions.length === 0 ? (
          <div style={{ textAlign: 'center', color: theme.tokens.textSecondary }}>
            Add at least one question to preview this quiz.
          </div>
        ) : finished ? (
          <div
            style={{
              background: theme.tokens.surface,
              border: `1px solid ${theme.tokens.border}`,
              borderRadius: 16,
              padding: 40,
              maxWidth: 480,
              width: '100%',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <h2 style={{ fontSize: 28, color: theme.tokens.textPrimary }}>Preview Complete</h2>
            <p style={{ fontSize: 18, color: theme.tokens.primary, fontWeight: 700 }}>
              {score} points
            </p>
            <p style={{ color: theme.tokens.textSecondary }}>
              {correctCount} of {quiz.questions.length} correct (
              {Math.round((correctCount / quiz.questions.length) * 100)}%)
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 8 }}>
              <button
                type="button"
                onClick={handleRestart}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '10px 20px',
                  borderRadius: 8,
                  border: `1px solid ${theme.tokens.border}`,
                  background: theme.tokens.surface,
                  color: theme.tokens.textPrimary,
                  fontWeight: 600,
                }}
              >
                <RotateCcw size={15} /> Restart
              </button>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '10px 20px',
                  borderRadius: 8,
                  border: 'none',
                  background: theme.tokens.primary,
                  color: '#FFFFFF',
                  fontWeight: 600,
                }}
              >
                Back to Editor
              </button>
            </div>
          </div>
        ) : question ? (
          <div
            style={{
              background: theme.tokens.surface,
              border: `1px solid ${theme.tokens.border}`,
              borderRadius: 16,
              padding: 32,
              maxWidth: 760,
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 24,
            }}
          >
            {/* Progress & Timer */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: theme.tokens.textSecondary }}>
                Question {currentIdx + 1} of {quiz.questions.length}
              </span>
              {question.timeLimitSeconds > 0 && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 14,
                    fontWeight: 700,
                    color: remainingSeconds <= 5 ? '#DC2626' : theme.tokens.primary,
                  }}
                >
                  <Clock size={16} /> {remainingSeconds}s
                </span>
              )}
            </div>

            <h3 style={{ fontSize: 24, lineHeight: 1.35, color: theme.tokens.textPrimary }}>
              {question.text || 'Untitled question'}
            </h3>

            {mediaUrl && (
              <img
                src={mediaUrl}
                alt="Question visual"
                style={{ maxHeight: 260, objectFit: 'contain', borderRadius: 10, margin: '0 auto' }}
              />
            )}

            {/* Answer UI by type */}
            {(question.type === 'multiple_choice' || question.type === 'image_question') && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {question.options.map((opt) => {
                  const isSelected = selectedIds.includes(opt.id);
                  const isCorrect = opt.id === question.correctAnswerId;
                  let borderColor = isSelected ? theme.tokens.primary : theme.tokens.optionBorder;
                  if (revealed && quiz.settings.showCorrectAnswer) {
                    if (isCorrect) borderColor = '#16A34A';
                    else if (isSelected) borderColor = '#DC2626';
                  }
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={revealed}
                      onClick={() => setSelectedIds([opt.id])}
                      style={{
                        padding: 16,
                        borderRadius: 10,
                        border: `2px solid ${borderColor}`,
                        background: isSelected
                          ? `${theme.tokens.primary}18`
                          : theme.tokens.optionBackground,
                        color: theme.tokens.textPrimary,
                        textAlign: 'left',
                        fontSize: 16,
                        fontWeight: 500,
                      }}
                    >
                      {opt.text || 'Empty option'}
                    </button>
                  );
                })}
              </div>
            )}

            {question.type === 'true_false' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {(['true', 'false'] as const).map((val) => {
                  const isSelected = selectedIds[0] === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={revealed}
                      onClick={() => setSelectedIds([val])}
                      style={{
                        padding: 18,
                        borderRadius: 10,
                        border: `2px solid ${isSelected ? theme.tokens.primary : theme.tokens.optionBorder}`,
                        background: isSelected
                          ? `${theme.tokens.primary}18`
                          : theme.tokens.optionBackground,
                        color: theme.tokens.textPrimary,
                        fontSize: 18,
                        fontWeight: 600,
                        textTransform: 'capitalize',
                      }}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            )}

            {question.type === 'multiple_select' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {question.options.map((opt) => {
                  const isSelected = selectedIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={revealed}
                      onClick={() =>
                        setSelectedIds((prev) =>
                          prev.includes(opt.id)
                            ? prev.filter((id) => id !== opt.id)
                            : [...prev, opt.id]
                        )
                      }
                      style={{
                        padding: 16,
                        borderRadius: 10,
                        border: `2px solid ${isSelected ? theme.tokens.primary : theme.tokens.optionBorder}`,
                        background: isSelected
                          ? `${theme.tokens.primary}18`
                          : theme.tokens.optionBackground,
                        color: theme.tokens.textPrimary,
                        textAlign: 'left',
                        fontSize: 16,
                        fontWeight: 500,
                      }}
                    >
                      {isSelected ? '☑ ' : '☐ '}
                      {opt.text || 'Empty option'}
                    </button>
                  );
                })}
              </div>
            )}

            {question.type === 'fill_in_the_blank' && (
              <input
                type="text"
                disabled={revealed}
                value={textAnswer}
                onChange={(e) => setTextAnswer(e.target.value)}
                placeholder="Type your answer…"
                style={{
                  padding: '14px 16px',
                  borderRadius: 10,
                  border: `2px solid ${theme.tokens.optionBorder}`,
                  background: theme.tokens.optionBackground,
                  color: theme.tokens.textPrimary,
                  fontSize: 16,
                }}
              />
            )}

            {question.type === 'matching_pairs' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {question.pairs.map((pair) => (
                  <div
                    key={pair.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 12,
                      alignItems: 'center',
                    }}
                  >
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 8,
                        border: `1px solid ${theme.tokens.border}`,
                        background: theme.tokens.optionBackground,
                      }}
                    >
                      {pair.left}
                    </div>
                    <select
                      disabled={revealed}
                      value={pairMap[pair.id] ?? ''}
                      onChange={(e) =>
                        setPairMap((prev) => ({ ...prev, [pair.id]: e.target.value }))
                      }
                      style={{
                        padding: '10px 14px',
                        borderRadius: 8,
                        border: `1px solid ${theme.tokens.optionBorder}`,
                        background: theme.tokens.optionBackground,
                        color: theme.tokens.textPrimary,
                      }}
                    >
                      <option value="">Select match…</option>
                      {question.pairs.map((p) => (
                        <option key={p.id} value={p.right}>
                          {p.right}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            {/* Reveal Feedback */}
            {revealed && lastResult && (
              <div
                style={{
                  padding: 16,
                  borderRadius: 10,
                  background: lastResult.isCorrect ? '#F0FDF4' : '#FEF2F2',
                  color: lastResult.isCorrect ? '#166534' : '#991B1B',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  {lastResult.isCorrect ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                  {lastResult.isCorrect ? `Correct! +${lastResult.points} pts` : 'Incorrect'}
                </div>
                {quiz.settings.showExplanation && question.explanation && (
                  <p style={{ fontSize: 14, margin: 0 }}>{question.explanation}</p>
                )}
              </div>
            )}

            {/* Footer Controls */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              {!revealed ? (
                <button
                  type="button"
                  onClick={handleSubmit}
                  style={{
                    padding: '10px 22px',
                    borderRadius: 8,
                    border: 'none',
                    background: theme.tokens.primary,
                    color: '#FFFFFF',
                    fontWeight: 600,
                    fontSize: 15,
                  }}
                >
                  Check Answer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleNext}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '10px 22px',
                    borderRadius: 8,
                    border: 'none',
                    background: theme.tokens.primary,
                    color: '#FFFFFF',
                    fontWeight: 600,
                    fontSize: 15,
                  }}
                >
                  {currentIdx + 1 >= quiz.questions.length ? 'Finish Preview' : 'Next Question'}
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

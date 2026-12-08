import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import type {
  Question,
  MultipleChoiceQuestion,
  ImageQuestion,
  MultipleSelectQuestion,
  FillInTheBlankQuestion,
  MatchingPairsQuestion,
} from '@quizora/quiz-schema';
import { useGameStore } from '../game-engine/game-store';
import styles from './GameplayScreen.module.css';

export default function GameplayScreen() {
  const {
    pkg,
    phase,
    questionOrder,
    currentQuestionIndex,
    participants,
    activeParticipantIndex,
    timer,
    isPaused,
    lastAnswerFeedback,
    gameMode,
    submitAnswer,
    togglePause,
    nextQuestion,
    goToLeaderboard,
  } = useGameStore();

  const question = questionOrder[currentQuestionIndex];
  const participant = participants[activeParticipantIndex];
  const rafRef = useRef<number>(0);

  // Resolve media URL if question has mediaId (created & revoked in useEffect for StrictMode safety)
  const [mediaInfo, setMediaInfo] = useState<{
    url: string;
    type: 'image' | 'audio' | 'video';
  } | null>(null);

  useEffect(() => {
    if (!pkg || !question?.mediaId) {
      setMediaInfo(null);
      return;
    }
    const asset = pkg.quiz.mediaAssets.find((m) => m.id === question.mediaId);
    if (!asset) {
      setMediaInfo(null);
      return;
    }
    const bytes = pkg.assets.get(asset.path);
    if (!bytes) {
      setMediaInfo(null);
      return;
    }
    const blob = new Blob([bytes.slice().buffer], { type: asset.mimeType });
    const objectUrl = URL.createObjectURL(blob);
    setMediaInfo({ url: objectUrl, type: asset.type });

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [pkg, question?.mediaId]);

  // Timer RAF loop
  useEffect(() => {
    if ((phase === 'question' || phase === 'answering') && !isPaused && timer.isRunning) {
      const loop = () => {
        useGameStore.getState().tick(performance.now());
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(rafRef.current);
    }
  }, [phase, isPaused, timer.isRunning]);

  // Keyboard shortcut: Escape = pause
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (phase === 'question' || phase === 'answering')) {
        togglePause();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [phase, togglePause]);

  const handleNext = useCallback(() => {
    if (participants.length > 1 && gameMode !== 'self_paced') {
      goToLeaderboard();
    } else {
      nextQuestion();
    }
  }, [participants.length, gameMode, goToLeaderboard, nextQuestion]);

  if (!question) return null;

  const isReveal = phase === 'answer_reveal';
  const totalMs = timer.durationSeconds * 1000;
  const timerPct = totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / totalMs)) : 1;
  const timerLow = timer.remainingMs < 5000 && timer.isRunning;

  return (
    <div className={styles.root}>
      {/* Top bar */}
      <div className={styles.topBar}>
        <div className={styles.questionCounter}>
          Q{currentQuestionIndex + 1}/{questionOrder.length}
        </div>
        {participant && (
          <div className={styles.activePlayer}>
            <span
              className={styles.playerDot}
              style={{ background: participant.color ?? 'var(--color-primary)' }}
            />
            {participant.name} · {participant.score} pts
          </div>
        )}
        <button className={styles.pauseBtn} onClick={togglePause}>
          {isPaused ? '▶ Resume' : '⏸ Pause'}
        </button>
      </div>

      {/* Timer bar */}
      {timer.durationSeconds > 0 && (
        <div className={styles.timerBarTrack}>
          <div
            className={`${styles.timerBar} ${timerLow ? styles.timerLow : ''}`}
            style={{ width: `${timerPct * 100}%` }}
          />
        </div>
      )}

      {/* Pause overlay */}
      {isPaused && (
        <div className={styles.pauseOverlay}>
          <div className={styles.pauseCard}>
            <h2>Paused</h2>
            <button className={styles.resumeBtn} onClick={togglePause}>
              ▶ Resume
            </button>
          </div>
        </div>
      )}

      <div className={styles.content}>
        {/* Question text */}
        <div className={styles.questionWrap}>
          <p className={styles.questionText}>{question.text}</p>
          {timer.durationSeconds > 0 && !isReveal && (
            <span className={`${styles.timerLabel} ${timerLow ? styles.timerLow : ''}`}>
              {Math.ceil(timer.remainingMs / 1000)}s
            </span>
          )}
        </div>

        {/* Media display */}
        {mediaInfo && (
          <div className={styles.mediaWrap}>
            {mediaInfo.type === 'image' && (
              <img src={mediaInfo.url} alt="Question media" className={styles.mediaImage} />
            )}
            {mediaInfo.type === 'audio' && (
              <audio controls src={mediaInfo.url} className={styles.mediaAudio} />
            )}
            {mediaInfo.type === 'video' && (
              <video controls src={mediaInfo.url} className={styles.mediaVideo} />
            )}
          </div>
        )}

        {/* Answer feedback */}
        {isReveal && lastAnswerFeedback && (
          <div
            className={`${styles.feedbackBanner} ${
              lastAnswerFeedback.isCorrect ? styles.feedbackCorrect : styles.feedbackWrong
            }`}
          >
            {lastAnswerFeedback.timedOut
              ? "⏰ Time's up!"
              : lastAnswerFeedback.isCorrect
                ? `✅ Correct! +${lastAnswerFeedback.pointsEarned} pts`
                : '❌ Incorrect'}
          </div>
        )}

        {/* Question UI */}
        {!isReveal ? (
          <QuestionInput key={question.id} question={question} onSubmit={submitAnswer} />
        ) : (
          <QuestionReveal question={question} />
        )}

        {/* Explanation */}
        {isReveal && question.explanation && (
          <div className={styles.explanation}>
            <strong>Explanation:</strong> {question.explanation}
          </div>
        )}

        {/* Next button */}
        {isReveal && (
          <button className={styles.nextBtn} onClick={handleNext} autoFocus>
            {currentQuestionIndex + 1 >= questionOrder.length ? 'Finish →' : 'Next Question →'}
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Question Input Components ─────────────────────────────────────────────

type SubmitFn = ReturnType<typeof useGameStore.getState>['submitAnswer'];

function QuestionInput({ question, onSubmit }: { question: Question; onSubmit: SubmitFn }) {
  if (question.type === 'multiple_choice' || question.type === 'image_question') {
    return <MCInput question={question} onSubmit={onSubmit} />;
  }
  if (question.type === 'true_false') {
    return <TFInput onSubmit={onSubmit} />;
  }
  if (question.type === 'multiple_select') {
    return <MSInput question={question} onSubmit={onSubmit} />;
  }
  if (question.type === 'fill_in_the_blank') {
    return <FIBInput onSubmit={onSubmit} />;
  }
  if (question.type === 'matching_pairs') {
    return <MatchingInput question={question} onSubmit={onSubmit} />;
  }
  return null;
}

function MCInput({
  question,
  onSubmit,
}: {
  question: MultipleChoiceQuestion | ImageQuestion;
  onSubmit: SubmitFn;
}) {
  return (
    <div className={styles.optionGrid}>
      {question.options.map((opt) => (
        <button
          key={opt.id}
          className={styles.optionBtn}
          onClick={() => onSubmit({ selectedIds: [opt.id] })}
        >
          {opt.text}
        </button>
      ))}
    </div>
  );
}

function TFInput({ onSubmit }: { onSubmit: SubmitFn }) {
  return (
    <div className={styles.tfRow}>
      <button
        className={`${styles.tfBtn} ${styles.tfTrue}`}
        onClick={() => onSubmit({ selectedIds: ['true'] })}
      >
        ✓ True
      </button>
      <button
        className={`${styles.tfBtn} ${styles.tfFalse}`}
        onClick={() => onSubmit({ selectedIds: ['false'] })}
      >
        ✗ False
      </button>
    </div>
  );
}

function MSInput({ question, onSubmit }: { question: MultipleSelectQuestion; onSubmit: SubmitFn }) {
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  return (
    <div className={styles.msWrap}>
      <div className={styles.optionGrid}>
        {question.options.map((opt) => (
          <button
            key={opt.id}
            className={`${styles.optionBtn} ${
              selected.includes(opt.id) ? styles.optionSelected : ''
            }`}
            onClick={() => toggle(opt.id)}
          >
            <span className={styles.checkbox}>{selected.includes(opt.id) ? '☑' : '☐'}</span>{' '}
            {opt.text}
          </button>
        ))}
      </div>
      <button
        className={styles.submitBtn}
        disabled={selected.length === 0}
        onClick={() => onSubmit({ selectedIds: selected })}
      >
        Submit Answer
      </button>
    </div>
  );
}

function FIBInput({ onSubmit }: { onSubmit: SubmitFn }) {
  const [text, setText] = useState('');
  return (
    <div className={styles.fibWrap}>
      <input
        className={styles.fibInput}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Type your answer…"
        onKeyDown={(e) =>
          e.key === 'Enter' && text.trim() && onSubmit({ selectedText: text.trim() })
        }
        autoFocus
      />
      <button
        className={styles.submitBtn}
        disabled={!text.trim()}
        onClick={() => onSubmit({ selectedText: text.trim() })}
      >
        Submit
      </button>
    </div>
  );
}

function MatchingInput({
  question,
  onSubmit,
}: {
  question: MatchingPairsQuestion;
  onSubmit: SubmitFn;
}) {
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const shuffledRights = useMemo(() => {
    const arr = question.pairs.map((p) => p.right);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }, [question.pairs]);

  const usedRights = new Set(Object.values(pairs));
  const unmatched = shuffledRights.filter((r) => !usedRights.has(r));
  const allMatched = question.pairs.every((p) => Boolean(pairs[p.id]));

  return (
    <div className={styles.matchWrap}>
      {question.pairs.map((pair) => (
        <div key={pair.id} className={styles.matchRow}>
          <span className={styles.matchLeft}>{pair.left}</span>
          <span className={styles.matchArrow}>→</span>
          <div className={styles.matchRight}>
            {pairs[pair.id] ? (
              <button
                className={styles.matchedChip}
                onClick={() =>
                  setPairs((prev) => {
                    const next = { ...prev };
                    delete next[pair.id];
                    return next;
                  })
                }
              >
                {pairs[pair.id]} ✕
              </button>
            ) : (
              <div className={styles.matchOptions}>
                {unmatched.map((r) => (
                  <button
                    key={r}
                    className={styles.matchOption}
                    onClick={() => setPairs((prev) => ({ ...prev, [pair.id]: r }))}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
      <button
        className={styles.submitBtn}
        disabled={!allMatched}
        onClick={() => onSubmit({ pairMap: pairs })}
      >
        Submit Pairs
      </button>
    </div>
  );
}

// ─── Reveal Components ────────────────────────────────────────────────────

function QuestionReveal({ question }: { question: Question }) {
  if (question.type === 'multiple_choice' || question.type === 'image_question') {
    return (
      <div className={styles.optionGrid}>
        {question.options.map((opt) => {
          const isCorrect = opt.id === question.correctAnswerId;
          return (
            <div
              key={opt.id}
              className={`${styles.optionBtn} ${
                isCorrect ? styles.optionCorrect : styles.optionNeutral
              }`}
            >
              {isCorrect ? '✓ ' : ''}
              {opt.text}
            </div>
          );
        })}
      </div>
    );
  }
  if (question.type === 'true_false') {
    const isTrue = question.correctAnswer === 'true';
    return (
      <div className={styles.tfRow}>
        <div className={`${styles.tfBtn} ${isTrue ? styles.optionCorrect : styles.tfTrue}`}>
          ✓ True
        </div>
        <div className={`${styles.tfBtn} ${!isTrue ? styles.optionCorrect : styles.tfFalse}`}>
          ✗ False
        </div>
      </div>
    );
  }
  if (question.type === 'multiple_select') {
    const correctSet = new Set(question.correctAnswerIds);
    return (
      <div className={styles.optionGrid}>
        {question.options.map((opt) => {
          const isCorrect = correctSet.has(opt.id);
          return (
            <div
              key={opt.id}
              className={`${styles.optionBtn} ${
                isCorrect ? styles.optionCorrect : styles.optionNeutral
              }`}
            >
              {isCorrect ? '✓ ' : ''}
              {opt.text}
            </div>
          );
        })}
      </div>
    );
  }
  if (question.type === 'fill_in_the_blank') {
    return (
      <div className={styles.fibReveal}>
        <span className={styles.revealLabel}>Accepted answers:</span>
        {(question as FillInTheBlankQuestion).acceptedAnswers.map((a, i) => (
          <span key={i} className={styles.acceptedAnswer}>
            {a}
          </span>
        ))}
      </div>
    );
  }
  if (question.type === 'matching_pairs') {
    return (
      <div className={styles.matchWrap}>
        {question.pairs.map((pair) => (
          <div key={pair.id} className={`${styles.matchRow} ${styles.optionCorrect}`}>
            <span className={styles.matchLeft}>{pair.left}</span>
            <span className={styles.matchArrow}>→</span>
            <span>{pair.right}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

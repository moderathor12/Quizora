import { v4 as uuidv4 } from 'uuid';
import { Trash2, Plus, Check, X, AlertCircle } from 'lucide-react';
import {
  validateQuestion,
  type Question,
  type MultipleChoiceQuestion,
  type TrueFalseQuestion,
  type MultipleSelectQuestion,
  type ImageQuestion,
  type FillInTheBlankQuestion,
  type MatchingPairsQuestion,
} from '@quizora/quiz-schema';
import { useEditorStore } from '../../app/editor-store';
import { MediaUploader } from './MediaUploader';
import styles from './QuestionEditor.module.css';

interface QuestionEditorProps {
  quizId: string;
  question: Question;
  questionIndex: number;
}

export function QuestionEditor({ quizId, question, questionIndex }: QuestionEditorProps) {
  const { updateQuestion, removeQuestion, attachMediaAsset, detachMediaAsset } = useEditorStore();

  const update = (updates: Partial<Question>) => {
    updateQuestion(question.id, updates);
  };

  const validation = validateQuestion(question);

  return (
    <div className={styles.editor}>
      {/* Question header */}
      <div className={styles.header}>
        <span className={styles.questionLabel}>Question {questionIndex + 1}</span>
        <span className={styles.typeBadge}>{getTypeLabel(question.type)}</span>
        <div style={{ flex: 1 }} />
        <button
          className={styles.deleteButton}
          onClick={() => {
            if (window.confirm('Delete this question?')) removeQuestion(question.id);
          }}
          aria-label="Delete question"
        >
          <Trash2 size={15} />
          Delete
        </button>
      </div>

      {/* Inline validation feedback */}
      {!validation.valid && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--space-2)',
            padding: 'var(--space-2) var(--space-5)',
            background: 'var(--color-warning-bg)',
            borderBottom: '1px solid var(--color-warning-border)',
            color: 'var(--color-warning)',
            fontSize: 'var(--font-size-xs)',
            fontWeight: 500,
          }}
        >
          <AlertCircle size={14} />
          <span>{validation.errors[0]?.message}</span>
        </div>
      )}

      {/* Question text */}
      <div className={styles.section}>
        <label className={styles.label} htmlFor={`question-text-${question.id}`}>
          Question text
        </label>
        <textarea
          id={`question-text-${question.id}`}
          className={styles.textarea}
          value={question.text}
          onChange={(e) => update({ text: e.target.value } as Partial<Question>)}
          placeholder="Type your question here…"
          rows={3}
        />
      </div>

      {/* Optional Media for non-image questions; required media inside ImageQuestionEditor */}
      {question.type !== 'image_question' && (
        <div className={styles.section}>
          <MediaUploader
            quizId={quizId}
            mediaId={question.mediaId}
            label="Optional media (image, audio, or video)"
            onAttach={(asset) =>
              attachMediaAsset(asset, { kind: 'question', questionId: question.id })
            }
            onRemove={() => detachMediaAsset({ kind: 'question', questionId: question.id })}
          />
        </div>
      )}

      {/* Type-specific editor */}
      {question.type === 'multiple_choice' && (
        <MultipleChoiceEditor question={question} onUpdate={update} />
      )}
      {question.type === 'true_false' && <TrueFalseEditor question={question} onUpdate={update} />}
      {question.type === 'multiple_select' && (
        <MultipleSelectEditor question={question} onUpdate={update} />
      )}
      {question.type === 'image_question' && (
        <ImageQuestionEditor
          quizId={quizId}
          question={question}
          onUpdate={update}
          onAttachMedia={(asset) =>
            attachMediaAsset(asset, { kind: 'question', questionId: question.id })
          }
          onRemoveMedia={() => detachMediaAsset({ kind: 'question', questionId: question.id })}
        />
      )}
      {question.type === 'fill_in_the_blank' && (
        <FillInTheBlankEditor question={question} onUpdate={update} />
      )}
      {question.type === 'matching_pairs' && (
        <MatchingPairsEditor question={question} onUpdate={update} />
      )}

      {/* Explanation */}
      <div className={styles.section}>
        <label className={styles.label} htmlFor={`question-explanation-${question.id}`}>
          Explanation (shown after answer)
        </label>
        <textarea
          id={`question-explanation-${question.id}`}
          className={styles.textarea}
          value={question.explanation ?? ''}
          onChange={(e) => update({ explanation: e.target.value } as Partial<Question>)}
          placeholder="Optional: explain the correct answer…"
          rows={2}
        />
      </div>
    </div>
  );
}

// ─── Multiple Choice ───────────────────────────────────────────────────────────

function MultipleChoiceEditor({
  question,
  onUpdate,
}: {
  question: MultipleChoiceQuestion;
  onUpdate: (u: Partial<Question>) => void;
}) {
  const addOption = () => {
    if (question.options.length >= 6) return;
    onUpdate({
      options: [...question.options, { id: uuidv4(), text: '' }],
    } as Partial<Question>);
  };

  const updateOption = (id: string, text: string) => {
    onUpdate({
      options: question.options.map((o) => (o.id === id ? { ...o, text } : o)),
    } as Partial<Question>);
  };

  const removeOption = (id: string) => {
    if (question.options.length <= 2) return;
    const opts = question.options.filter((o) => o.id !== id);
    onUpdate({
      options: opts,
      correctAnswerId:
        question.correctAnswerId === id ? (opts[0]?.id ?? '') : question.correctAnswerId,
    } as Partial<Question>);
  };

  return (
    <div className={styles.section}>
      <label className={styles.label}>Answer options</label>
      <div className={styles.optionList}>
        {question.options.map((opt, idx) => (
          <div
            key={opt.id}
            className={`${styles.option} ${
              question.correctAnswerId === opt.id ? styles.optionCorrect : ''
            }`}
          >
            <button
              className={`${styles.correctToggle} ${
                question.correctAnswerId === opt.id ? styles.correctToggleActive : ''
              }`}
              onClick={() => onUpdate({ correctAnswerId: opt.id } as Partial<Question>)}
              aria-label={`Mark option ${idx + 1} as correct`}
              title={question.correctAnswerId === opt.id ? 'Correct answer' : 'Mark as correct'}
            >
              <Check size={14} />
            </button>
            <input
              className={styles.optionInput}
              value={opt.text}
              onChange={(e) => updateOption(opt.id, e.target.value)}
              placeholder={`Option ${idx + 1}`}
            />
            <button
              className={styles.removeOption}
              onClick={() => removeOption(opt.id)}
              aria-label="Remove option"
              disabled={question.options.length <= 2}
            >
              <X size={14} />
            </button>
          </div>
        ))}
        {question.options.length < 6 && (
          <button className={styles.addOptionBtn} onClick={addOption}>
            <Plus size={14} /> Add option
          </button>
        )}
      </div>
    </div>
  );
}

// ─── True / False ──────────────────────────────────────────────────────────────

function TrueFalseEditor({
  question,
  onUpdate,
}: {
  question: TrueFalseQuestion;
  onUpdate: (u: Partial<Question>) => void;
}) {
  return (
    <div className={styles.section}>
      <label className={styles.label}>Correct answer</label>
      <div className={styles.tfButtons}>
        <button
          className={`${styles.tfBtn} ${question.correctAnswer === 'true' ? styles.tfBtnActive : ''}`}
          onClick={() => onUpdate({ correctAnswer: 'true' } as Partial<Question>)}
        >
          True
        </button>
        <button
          className={`${styles.tfBtn} ${question.correctAnswer === 'false' ? styles.tfBtnActive : ''}`}
          onClick={() => onUpdate({ correctAnswer: 'false' } as Partial<Question>)}
        >
          False
        </button>
      </div>
    </div>
  );
}

// ─── Multiple Select ───────────────────────────────────────────────────────────

function MultipleSelectEditor({
  question,
  onUpdate,
}: {
  question: MultipleSelectQuestion;
  onUpdate: (u: Partial<Question>) => void;
}) {
  const toggleCorrect = (id: string) => {
    const ids = question.correctAnswerIds.includes(id)
      ? question.correctAnswerIds.filter((x) => x !== id)
      : [...question.correctAnswerIds, id];
    if (ids.length === 0) return;
    onUpdate({ correctAnswerIds: ids } as Partial<Question>);
  };

  const addOption = () => {
    if (question.options.length >= 8) return;
    onUpdate({ options: [...question.options, { id: uuidv4(), text: '' }] } as Partial<Question>);
  };

  const updateOption = (id: string, text: string) => {
    onUpdate({
      options: question.options.map((o) => (o.id === id ? { ...o, text } : o)),
    } as Partial<Question>);
  };

  const removeOption = (id: string) => {
    if (question.options.length <= 2) return;
    const opts = question.options.filter((o) => o.id !== id);
    const correctIds = question.correctAnswerIds.filter((x) => x !== id);
    onUpdate({
      options: opts,
      correctAnswerIds: correctIds.length > 0 ? correctIds : [opts[0]?.id ?? ''],
    } as Partial<Question>);
  };

  return (
    <div className={styles.section}>
      <label className={styles.label}>Options (select all correct)</label>
      <div className={styles.optionList}>
        {question.options.map((opt, idx) => {
          const isCorrect = question.correctAnswerIds.includes(opt.id);
          return (
            <div
              key={opt.id}
              className={`${styles.option} ${isCorrect ? styles.optionCorrect : ''}`}
            >
              <button
                className={`${styles.correctToggle} ${isCorrect ? styles.correctToggleActive : ''}`}
                onClick={() => toggleCorrect(opt.id)}
                aria-label={`Toggle option ${idx + 1} as correct`}
              >
                <Check size={14} />
              </button>
              <input
                className={styles.optionInput}
                value={opt.text}
                onChange={(e) => updateOption(opt.id, e.target.value)}
                placeholder={`Option ${idx + 1}`}
              />
              <button
                className={styles.removeOption}
                onClick={() => removeOption(opt.id)}
                disabled={question.options.length <= 2}
                aria-label="Remove option"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
        {question.options.length < 8 && (
          <button className={styles.addOptionBtn} onClick={addOption}>
            <Plus size={14} /> Add option
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Image Question ────────────────────────────────────────────────────────────

function ImageQuestionEditor({
  quizId,
  question,
  onUpdate,
  onAttachMedia,
  onRemoveMedia,
}: {
  quizId: string;
  question: ImageQuestion;
  onUpdate: (u: Partial<Question>) => void;
  onAttachMedia: (asset: import('@quizora/quiz-schema').MediaAsset) => void;
  onRemoveMedia: () => void;
}) {
  const addOption = () => {
    if (question.options.length >= 6) return;
    onUpdate({ options: [...question.options, { id: uuidv4(), text: '' }] } as Partial<Question>);
  };

  const updateOption = (id: string, text: string) => {
    onUpdate({
      options: question.options.map((o) => (o.id === id ? { ...o, text } : o)),
    } as Partial<Question>);
  };

  const removeOption = (id: string) => {
    if (question.options.length <= 2) return;
    const opts = question.options.filter((o) => o.id !== id);
    onUpdate({
      options: opts,
      correctAnswerId:
        question.correctAnswerId === id ? (opts[0]?.id ?? '') : question.correctAnswerId,
    } as Partial<Question>);
  };

  return (
    <>
      <div className={styles.section}>
        <MediaUploader
          quizId={quizId}
          mediaId={question.mediaId || undefined}
          accept="image/*"
          label="Question image"
          required
          onAttach={onAttachMedia}
          onRemove={onRemoveMedia}
        />
      </div>
      <div className={styles.section}>
        <label className={styles.label}>Answer options</label>
        <div className={styles.optionList}>
          {question.options.map((opt, idx) => (
            <div
              key={opt.id}
              className={`${styles.option} ${
                question.correctAnswerId === opt.id ? styles.optionCorrect : ''
              }`}
            >
              <button
                className={`${styles.correctToggle} ${
                  question.correctAnswerId === opt.id ? styles.correctToggleActive : ''
                }`}
                onClick={() => onUpdate({ correctAnswerId: opt.id } as Partial<Question>)}
                aria-label={`Mark option ${idx + 1} as correct`}
              >
                <Check size={14} />
              </button>
              <input
                className={styles.optionInput}
                value={opt.text}
                onChange={(e) => updateOption(opt.id, e.target.value)}
                placeholder={`Option ${idx + 1}`}
              />
              <button
                className={styles.removeOption}
                onClick={() => removeOption(opt.id)}
                disabled={question.options.length <= 2}
                aria-label="Remove option"
              >
                <X size={14} />
              </button>
            </div>
          ))}
          {question.options.length < 6 && (
            <button className={styles.addOptionBtn} onClick={addOption}>
              <Plus size={14} /> Add option
            </button>
          )}
        </div>
      </div>
    </>
  );
}

// ─── Fill in the Blank ─────────────────────────────────────────────────────────

function FillInTheBlankEditor({
  question,
  onUpdate,
}: {
  question: FillInTheBlankQuestion;
  onUpdate: (u: Partial<Question>) => void;
}) {
  const updateAnswer = (index: number, value: string) => {
    const answers = [...question.acceptedAnswers];
    answers[index] = value;
    onUpdate({ acceptedAnswers: answers } as Partial<Question>);
  };

  const addAnswer = () => {
    onUpdate({ acceptedAnswers: [...question.acceptedAnswers, ''] } as Partial<Question>);
  };

  const removeAnswer = (index: number) => {
    if (question.acceptedAnswers.length <= 1) return;
    const answers = question.acceptedAnswers.filter((_, i) => i !== index);
    onUpdate({ acceptedAnswers: answers } as Partial<Question>);
  };

  return (
    <div className={styles.section}>
      <label className={styles.label}>Accepted answers</label>
      <p className={styles.hint}>
        Use <code>___</code> in the question text to mark the blank position. Add all acceptable
        answers.
      </p>
      <div className={styles.optionList}>
        {question.acceptedAnswers.map((ans, idx) => (
          <div key={idx} className={styles.option}>
            <span className={styles.answerIndex}>{idx + 1}.</span>
            <input
              className={styles.optionInput}
              value={ans}
              onChange={(e) => updateAnswer(idx, e.target.value)}
              placeholder={`Accepted answer ${idx + 1}`}
            />
            {question.acceptedAnswers.length > 1 && (
              <button
                className={styles.removeOption}
                onClick={() => removeAnswer(idx)}
                aria-label="Remove answer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        ))}
        <button className={styles.addOptionBtn} onClick={addAnswer}>
          <Plus size={14} /> Add accepted answer
        </button>
      </div>
      <div className={styles.checkboxRow}>
        <input
          type="checkbox"
          id={`case-sensitive-${question.id}`}
          checked={question.caseSensitive}
          onChange={(e) => onUpdate({ caseSensitive: e.target.checked } as Partial<Question>)}
        />
        <label htmlFor={`case-sensitive-${question.id}`} className={styles.checkboxLabel}>
          Case sensitive
        </label>
      </div>
      <div className={styles.checkboxRow}>
        <input
          type="checkbox"
          id={`whitespace-norm-${question.id}`}
          checked={question.normalizeWhitespace}
          onChange={(e) => onUpdate({ normalizeWhitespace: e.target.checked } as Partial<Question>)}
        />
        <label htmlFor={`whitespace-norm-${question.id}`} className={styles.checkboxLabel}>
          Trim and normalize whitespace
        </label>
      </div>
    </div>
  );
}

// ─── Matching Pairs ────────────────────────────────────────────────────────────

function MatchingPairsEditor({
  question,
  onUpdate,
}: {
  question: MatchingPairsQuestion;
  onUpdate: (u: Partial<Question>) => void;
}) {
  const updatePair = (id: string, side: 'left' | 'right', value: string) => {
    onUpdate({
      pairs: question.pairs.map((p) => (p.id === id ? { ...p, [side]: value } : p)),
    } as Partial<Question>);
  };

  const addPair = () => {
    if (question.pairs.length >= 8) return;
    onUpdate({
      pairs: [...question.pairs, { id: uuidv4(), left: '', right: '' }],
    } as Partial<Question>);
  };

  const removePair = (id: string) => {
    if (question.pairs.length <= 2) return;
    onUpdate({ pairs: question.pairs.filter((p) => p.id !== id) } as Partial<Question>);
  };

  return (
    <div className={styles.section}>
      <label className={styles.label}>Matching pairs</label>
      <div className={styles.pairsHeader}>
        <span>Left</span>
        <span>Right</span>
      </div>
      <div className={styles.pairList}>
        {question.pairs.map((pair, idx) => (
          <div key={pair.id} className={styles.pair}>
            <input
              className={styles.pairInput}
              value={pair.left}
              onChange={(e) => updatePair(pair.id, 'left', e.target.value)}
              placeholder={`Left ${idx + 1}`}
            />
            <span className={styles.pairArrow}>↔</span>
            <input
              className={styles.pairInput}
              value={pair.right}
              onChange={(e) => updatePair(pair.id, 'right', e.target.value)}
              placeholder={`Right ${idx + 1}`}
            />
            <button
              className={styles.removeOption}
              onClick={() => removePair(pair.id)}
              disabled={question.pairs.length <= 2}
              aria-label="Remove pair"
            >
              <X size={14} />
            </button>
          </div>
        ))}
        {question.pairs.length < 8 && (
          <button className={styles.addOptionBtn} onClick={addPair}>
            <Plus size={14} /> Add pair
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function getTypeLabel(type: Question['type']): string {
  const labels: Record<Question['type'], string> = {
    multiple_choice: 'Multiple Choice',
    true_false: 'True / False',
    multiple_select: 'Multiple Select',
    image_question: 'Image Question',
    fill_in_the_blank: 'Fill in the Blank',
    matching_pairs: 'Matching Pairs',
  };
  return labels[type];
}

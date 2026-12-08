import type { Question } from '@quizora/quiz-schema';
import { useEditorStore } from '../../app/editor-store';
import styles from '../editor/EditorLayout.module.css';

interface QuestionSettingsProps {
  question: Question;
}

export function QuestionSettings({ question }: QuestionSettingsProps) {
  const { updateQuestion } = useEditorStore();

  const update = (updates: Partial<Question>) => updateQuestion(question.id, updates);

  return (
    <>
      <p className={styles.settingsPanelTitle}>Question Settings</p>

      <div className={styles.settingGroup}>
        {/* Timer */}
        <label className={styles.settingLabel}>
          <span className={styles.settingLabelText}>Timer (seconds)</span>
          <span className={styles.settingLabelHint}>0 = no timer</span>
          <input
            type="number"
            className={styles.settingInput}
            min={0}
            max={300}
            value={question.timeLimitSeconds}
            onChange={(e) =>
              update({
                timeLimitSeconds: Math.max(0, parseInt(e.target.value, 10) || 0),
              } as Partial<Question>)
            }
          />
        </label>

        {/* Points */}
        <label className={styles.settingLabel}>
          <span className={styles.settingLabelText}>Points</span>
          <span className={styles.settingLabelHint}>Points for a correct answer</span>
          <input
            type="number"
            className={styles.settingInput}
            min={0}
            max={10000}
            step={100}
            value={question.points}
            onChange={(e) =>
              update({
                points: Math.max(0, parseInt(e.target.value, 10) || 0),
              } as Partial<Question>)
            }
          />
        </label>
      </div>

      <div className={styles.settingDivider} />

      {/* Partial credit (Multiple Select) */}
      {question.type === 'multiple_select' && (
        <label className={styles.settingToggle}>
          <span className={styles.settingLabelText}>Partial credit</span>
          <input
            type="checkbox"
            checked={question.allowPartialCredit}
            onChange={(e) => update({ allowPartialCredit: e.target.checked } as Partial<Question>)}
          />
        </label>
      )}

      {/* Case sensitivity (Fill in blank) */}
      {question.type === 'fill_in_the_blank' && (
        <label className={styles.settingToggle}>
          <span className={styles.settingLabelText}>Case sensitive</span>
          <input
            type="checkbox"
            checked={question.caseSensitive}
            onChange={(e) => update({ caseSensitive: e.target.checked } as Partial<Question>)}
          />
        </label>
      )}
    </>
  );
}

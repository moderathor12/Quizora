import { useMemo } from 'react';
import { useGameStore } from '../game-engine/game-store';
import { useViewerStore } from '../app/viewer-store';
import styles from './QuizPreviewPanel.module.css';

export default function QuizPreviewPanel() {
  const { pkg, unloadPackage } = useGameStore();
  const setScreen = useViewerStore((s) => s.setScreen);

  const coverUrl = useMemo(() => {
    if (!pkg || !pkg.quiz.coverMediaId) return null;
    const assetMeta = pkg.quiz.mediaAssets.find((m) => m.id === pkg.quiz.coverMediaId);
    if (!assetMeta) return null;
    const bytes = pkg.assets.get(assetMeta.path);
    if (!bytes) return null;
    const blob = new Blob([bytes.slice().buffer], { type: assetMeta.mimeType });
    return URL.createObjectURL(blob);
  }, [pkg]);

  if (!pkg) return null;
  const quiz = pkg.quiz;
  const availableModes = quiz.settings.availableGameModes ?? ['individual'];

  return (
    <div className={styles.panel}>
      <div className={styles.topBar}>
        <button className={styles.backBtn} onClick={unloadPackage}>
          ← Back
        </button>
      </div>
      {quiz.coverMediaId && (
        <div className={styles.coverWrap}>
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={quiz.title}
              style={{ maxWidth: '100%', maxHeight: 180, borderRadius: '0.5rem', objectFit: 'cover' }}
            />
          ) : (
            <div className={styles.coverPlaceholder}>📚</div>
          )}
        </div>
      )}
      <h1 className={styles.title}>{quiz.title}</h1>
      {quiz.description && <p className={styles.description}>{quiz.description}</p>}
      <div className={styles.meta}>
        {quiz.author && <span className={styles.metaChip}>👤 {quiz.author}</span>}
        <span className={styles.metaChip}>📝 {quiz.questions.length} questions</span>
        <span className={styles.metaChip}>🎯 {quiz.settings.defaultPoints} pts each</span>
        {quiz.settings.defaultTimeLimitSeconds > 0 && (
          <span className={styles.metaChip}>
            ⏱ {quiz.settings.defaultTimeLimitSeconds}s per question
          </span>
        )}
      </div>
      <div className={styles.modes}>
        <p className={styles.modesLabel}>Available game modes:</p>
        <div className={styles.modeList}>
          {availableModes.map((m) => (
            <span key={m} className={styles.modeChip}>
              {m.replace('_', ' ')}
            </span>
          ))}
        </div>
      </div>
      <button className={styles.startBtn} onClick={() => setScreen('mode_select')}>
        Start Quiz →
      </button>
    </div>
  );
}

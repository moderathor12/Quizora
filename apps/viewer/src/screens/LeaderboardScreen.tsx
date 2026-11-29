import { useGameStore } from '../game-engine/game-store';
import styles from './LeaderboardScreen.module.css';

export default function LeaderboardScreen() {
  const { participants, questionOrder, currentQuestionIndex, nextQuestion } = useGameStore();
  const sorted = [...participants].sort((a, b) => b.score - a.score);
  const isLast = currentQuestionIndex + 1 >= questionOrder.length;

  return (
    <div className={styles.root}>
      <div className={styles.card}>
        <h1 className={styles.title}>🏆 Leaderboard</h1>
        <p className={styles.sub}>
          After Q{currentQuestionIndex + 1} of {questionOrder.length}
        </p>
        <div className={styles.list}>
          {sorted.map((p, i) => (
            <div key={p.id} className={`${styles.row} ${i === 0 ? styles.first : ''}`}>
              <span className={styles.rank}>
                {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`}
              </span>
              <span
                className={styles.colorDot}
                style={{ background: p.color ?? 'var(--color-primary)' }}
              />
              <span className={styles.name}>{p.name}</span>
              <span className={styles.score}>{p.score} pts</span>
            </div>
          ))}
        </div>
        <button className={styles.nextBtn} onClick={nextQuestion}>
          {isLast ? 'See Final Results →' : 'Next Question →'}
        </button>
      </div>
    </div>
  );
}

import { useCallback } from 'react';
import { resultsToCSV } from '@quizora/game-core';
import { useGameStore } from '../game-engine/game-store';
import { exportCsvReport } from '../services/viewer-bridge';
import styles from './ResultsScreen.module.css';

export default function ResultsScreen() {
  const { sessionResults, resetToIdle, pkg, questionOrder } = useGameStore();

  const handleExportCSV = useCallback(async () => {
    if (!sessionResults) return;
    const csv = resultsToCSV(sessionResults);
    const filename = `${sessionResults.quizTitle.replace(/[^a-z0-9]/gi, '_')}_results_${new Date().toISOString().slice(0, 10)}.csv`;
    await exportCsvReport(filename, csv);
  }, [sessionResults]);

  if (!sessionResults) return null;

  const sorted = [...sessionResults.participantResults].sort(
    (a, b) => b.totalScore - a.totalScore
  );
  const quizTitle = sessionResults.quizTitle;

  return (
    <div className={styles.root}>
      <div className={styles.card}>
        <div className={styles.headerRow}>
          <h1 className={styles.title}>🎉 Final Results</h1>
          <p className={styles.quizTitle}>{quizTitle}</p>
        </div>

        <div className={styles.podium}>
          {sorted.slice(0, 3).map((pr, i) => (
            <div
              key={pr.participant.id}
              className={`${styles.podiumSlot} ${i === 0 ? styles.podiumFirst : ''}`}
            >
              <div className={styles.podiumMedal}>
                {i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}
              </div>
              <div className={styles.podiumName}>{pr.participant.name}</div>
              <div className={styles.podiumScore}>{pr.totalScore} pts</div>
              <div className={styles.podiumAcc}>{pr.accuracyPercent}%</div>
            </div>
          ))}
        </div>

        {sorted.length > 3 && (
          <div className={styles.othersList}>
            {sorted.slice(3).map((pr, i) => (
              <div key={pr.participant.id} className={styles.otherRow}>
                <span className={styles.otherRank}>{i + 4}.</span>
                <span className={styles.otherName}>{pr.participant.name}</span>
                <span className={styles.otherScore}>{pr.totalScore} pts</span>
                <span className={styles.otherAcc}>{pr.accuracyPercent}%</span>
              </div>
            ))}
          </div>
        )}

        {questionOrder.length > 0 && (
          <details className={styles.breakdown}>
            <summary className={styles.breakdownSummary}>Per-question breakdown</summary>
            <div className={styles.breakdownTable}>
              <div className={styles.tableHeader}>
                <span>Q#</span>
                <span>Question</span>
                {sorted.map((pr) => (
                  <span key={pr.participant.id}>{pr.participant.name}</span>
                ))}
              </div>
              {questionOrder.map((q, qi) => (
                <div key={q.id} className={styles.tableRow}>
                  <span>{qi + 1}</span>
                  <span className={styles.qText}>
                    {q.text.slice(0, 40)}
                    {q.text.length > 40 ? '…' : ''}
                  </span>
                  {sorted.map((pr) => {
                    const ans = pr.answers.find((a) => a.questionId === q.id);
                    return (
                      <span
                        key={pr.participant.id}
                        className={ans?.isCorrect ? styles.cellCorrect : styles.cellWrong}
                      >
                        {ans ? (ans.isCorrect ? '✓' : '✗') : '—'}
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
          </details>
        )}

        <div className={styles.actions}>
          <button className={styles.exportBtn} onClick={handleExportCSV}>
            📥 Export CSV
          </button>
          <button className={styles.againBtn} onClick={resetToIdle}>
            Play Again
          </button>
          {pkg && (
            <button
              className={styles.homeBtn}
              onClick={() => useGameStore.getState().unloadPackage()}
            >
              Back to Home
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

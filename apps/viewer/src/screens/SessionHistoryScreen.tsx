import { useState, useEffect, useCallback } from 'react';
import { resultsToCSV } from '@quizora/game-core';
import {
  listStoredSessions,
  deleteStoredSession,
  exportCsvReport,
  type StoredSessionRecord,
} from '../services/viewer-bridge';
import { useViewerStore } from '../app/viewer-store';
import styles from './SessionHistoryScreen.module.css';

export default function SessionHistoryScreen() {
  const { setScreen } = useViewerStore();
  const [sessions, setSessions] = useState<StoredSessionRecord[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listStoredSessions().then((s) => {
      setSessions(s);
      setLoading(false);
    });
  }, []);

  const handleDelete = useCallback(async (id: string) => {
    if (!confirm('Delete this session record?')) return;
    await deleteStoredSession(id);
    setSessions((prev) => prev.filter((s) => s.summary.id !== id));
  }, []);

  const handleExport = useCallback(async (session: StoredSessionRecord) => {
    const csv = resultsToCSV(session.results);
    const filename = `${session.summary.quizTitle.replace(/[^a-z0-9]/gi, '_')}_${session.summary.startedAt.slice(0, 10)}.csv`;
    await exportCsvReport(filename, csv);
  }, []);

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={() => setScreen('home')}>
          ← Back
        </button>
        <h1 className={styles.title}>Session History</h1>
      </header>
      <main className={styles.main}>
        {loading && <p className={styles.empty}>Loading…</p>}
        {!loading && sessions.length === 0 && (
          <div className={styles.empty}>
            <p>No saved sessions yet.</p>
            <p>Play a quiz and your results will appear here.</p>
          </div>
        )}
        {sessions.map((session) => {
          const s = session.summary;
          const isExpanded = expanded === s.id;
          return (
            <div key={s.id} className={styles.sessionCard}>
              <div
                className={styles.sessionHeader}
                onClick={() => setExpanded(isExpanded ? null : s.id)}
              >
                <div className={styles.sessionInfo}>
                  <span className={styles.sessionTitle}>{s.quizTitle}</span>
                  <span className={styles.sessionMeta}>
                    {new Date(s.startedAt).toLocaleString()} · {s.gameMode} · {s.participantCount}{' '}
                    player{s.participantCount !== 1 ? 's' : ''} · Top: {s.totalScore} pts
                  </span>
                </div>
                <div className={styles.sessionActions}>
                  <button
                    className={styles.actionBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleExport(session);
                    }}
                  >
                    📥 CSV
                  </button>
                  <button
                    className={styles.actionBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(s.id);
                    }}
                  >
                    🗑
                  </button>
                  <span className={styles.chevron}>{isExpanded ? '▲' : '▼'}</span>
                </div>
              </div>
              {isExpanded && (
                <div className={styles.sessionDetail}>
                  {session.results.participantResults.map((pr, i) => (
                    <div key={pr.participant.id} className={styles.participantRow}>
                      <span className={styles.rank}>{i + 1}.</span>
                      <span className={styles.pName}>{pr.participant.name}</span>
                      <span className={styles.pScore}>{pr.totalScore} pts</span>
                      <span className={styles.pAcc}>{pr.accuracyPercent}% accuracy</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </main>
    </div>
  );
}

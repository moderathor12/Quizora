import { useCallback } from 'react';
import { QuizoraLogo } from '@quizora/ui';
import { useGameStore } from '../game-engine/game-store';
import { useViewerStore } from '../app/viewer-store';
import { pickQuizxFileDialog, openQuizxByPath, getRecentQuizzes } from '../services/viewer-bridge';
import QuizPreviewPanel from './QuizPreviewPanel';
import styles from './HomeScreen.module.css';

interface Props {
  isLoading: boolean;
  loadError: string | null;
}

export default function HomeScreen({ isLoading, loadError }: Props) {
  const { phase, pkg, loadPackage } = useGameStore();
  const { setScreen, setLoading, setLoadError, locale, setLocale } = useViewerStore();
  const recent = getRecentQuizzes();

  const handleOpen = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const result = await pickQuizxFileDialog();
    setLoading(false);
    if (!result) return;
    if (result.package) loadPackage(result.package);
    else setLoadError(result.validation.errors[0]?.message ?? 'Failed to load quiz.');
  }, [loadPackage, setLoading, setLoadError]);

  const handleReopen = useCallback(
    async (filePath: string) => {
      setLoading(true);
      setLoadError(null);
      const result = await openQuizxByPath(filePath);
      setLoading(false);
      if (result.package) loadPackage(result.package);
      else setLoadError(result.validation.errors[0]?.message ?? 'Failed to load quiz.');
    },
    [loadPackage, setLoading, setLoadError]
  );

  const showPreview = phase === 'ready' && pkg;

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <QuizoraLogo variant="primary" surface="light" productLabel="Viewer" size={34} />
        <div className={styles.headerRight}>
          <button
            className={styles.localeBtn}
            onClick={() => setLocale(locale === 'en' ? 'az' : 'en')}
          >
            {locale === 'en' ? 'AZ' : 'EN'}
          </button>
        </div>
      </header>

      <main className={styles.main}>
        {showPreview ? (
          <QuizPreviewPanel />
        ) : (
          <div className={styles.hero}>
            <h1 className={styles.heroTitle}>Create. Export. Play.</h1>
            <p className={styles.heroSubtitle}>Open a Quizora package (.quizx) to start playing.</p>

            <div
              className={styles.dropZone}
              onClick={handleOpen}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && handleOpen()}
            >
              <div className={styles.dropIcon}>📦</div>
              <p className={styles.dropText}>
                Drag & drop a <strong>.quizx</strong> file here
              </p>
              <p className={styles.dropOr}>or</p>
              <button
                className={styles.openBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpen();
                }}
                disabled={isLoading}
              >
                {isLoading ? 'Opening…' : 'Open Quiz File'}
              </button>
            </div>

            {loadError && <div className={styles.errorBanner}>{loadError}</div>}
          </div>
        )}

        {recent.length > 0 && !showPreview && (
          <section className={styles.recent}>
            <h2 className={styles.recentTitle}>Recent</h2>
            <ul className={styles.recentList}>
              {recent.slice(0, 8).map((entry) => (
                <li key={entry.packageId} className={styles.recentItem}>
                  <div className={styles.recentInfo}>
                    <span className={styles.recentName}>{entry.title}</span>
                    <span className={styles.recentMeta}>
                      {entry.questionCount} questions •{' '}
                      {new Date(entry.openedAt).toLocaleDateString()}
                    </span>
                  </div>
                  {entry.filePath && (
                    <button
                      className={styles.recentBtn}
                      onClick={() => {
                        if (entry.filePath) void handleReopen(entry.filePath);
                      }}
                    >
                      Open
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <footer className={styles.footer}>
        <button className={styles.footerTab} onClick={() => setScreen('history')}>
          📋 Session History
        </button>
        <span className={styles.footerVersion}>Quizora Viewer</span>
      </footer>
    </div>
  );
}

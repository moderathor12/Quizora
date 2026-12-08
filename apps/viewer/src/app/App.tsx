import { useEffect, useCallback } from 'react';
import { useGameStore } from '../game-engine/game-store';
import { useViewerStore } from './viewer-store';
import { useDragDropQuizx } from '../services/drag-drop';
import {
  openQuizxFromBuffer,
  openQuizxByPath,
  checkStartupQuizxFile,
} from '../services/viewer-bridge';
import HomeScreen from '../screens/HomeScreen';
import ModeSelectionScreen from '../screens/ModeSelectionScreen';
import GameplayScreen from '../screens/GameplayScreen';
import LeaderboardScreen from '../screens/LeaderboardScreen';
import ResultsScreen from '../screens/ResultsScreen';
import SessionHistoryScreen from '../screens/SessionHistoryScreen';
import styles from './App.module.css';

export default function App() {
  const phase = useGameStore((s) => s.phase);
  const loadPackage = useGameStore((s) => s.loadPackage);
  const { screen, isDragOver, isLoading, loadError, setDragOver, setLoading, setLoadError } =
    useViewerStore();

  const handleDrop = useCallback(
    async (buffer: ArrayBuffer, fileName: string) => {
      setLoading(true);
      setLoadError(null);
      const result = await openQuizxFromBuffer(buffer, fileName);
      setLoading(false);
      if (result.package) {
        loadPackage(result.package);
      } else {
        setLoadError(result.validation.errors[0]?.message ?? 'Failed to load quiz.');
      }
    },
    [loadPackage, setLoading, setLoadError]
  );

  useDragDropQuizx(handleDrop, setDragOver);

  // Check for startup file (double-click / file association)
  useEffect(() => {
    checkStartupQuizxFile().then(async (path) => {
      if (!path) return;
      const result = await openQuizxByPath(path);
      if (result.package) loadPackage(result.package);
    });
  }, [loadPackage]);

  const dragOverlay = isDragOver ? (
    <div className={styles.dragOverlay}>
      <div className={styles.dragMessage}>Drop .quizx file to open</div>
    </div>
  ) : null;

  const loadingOverlay = isLoading ? (
    <div className={styles.loadingOverlay}>
      <div className={styles.spinner} />
      <p>Opening quiz package…</p>
    </div>
  ) : null;

  let content: JSX.Element;
  if (phase === 'question' || phase === 'answering' || phase === 'answer_reveal') {
    content = <GameplayScreen />;
  } else if (phase === 'leaderboard') {
    content = <LeaderboardScreen />;
  } else if (phase === 'results') {
    content = <ResultsScreen />;
  } else if (screen === 'mode_select' && phase === 'ready') {
    content = <ModeSelectionScreen />;
  } else if (screen === 'history') {
    content = <SessionHistoryScreen />;
  } else {
    content = <HomeScreen isLoading={isLoading} loadError={loadError} />;
  }

  return (
    <div className={styles.root}>
      {content}
      {dragOverlay}
      {loadingOverlay}
    </div>
  );
}

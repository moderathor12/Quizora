import { useState, useCallback, type Dispatch, type SetStateAction } from 'react';
import type { GameMode } from '@quizora/quiz-schema';
import type { Participant } from '@quizora/game-core';
import { useGameStore } from '../game-engine/game-store';
import { v4 as uuidv4 } from 'uuid';
import styles from './ModeSelectionScreen.module.css';

const COLORS = [
  '#2459D6',
  '#16A34A',
  '#F59E0B',
  '#DC2626',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#F97316',
];

export default function ModeSelectionScreen() {
  const { pkg, startSession, unloadPackage } = useGameStore();
  const quiz = pkg?.quiz;
  const availableModes: GameMode[] = quiz?.settings.availableGameModes ?? ['individual'];

  const [mode, setMode] = useState<GameMode>(availableModes[0] ?? 'individual');
  const [playerNames, setPlayerNames] = useState<string[]>(['Player 1']);
  const [teamNames, setTeamNames] = useState<string[]>(['Team A', 'Team B']);

  const addPlayer = () => setPlayerNames((p) => [...p, `Player ${p.length + 1}`]);
  const addTeam = () =>
    setTeamNames((t) => [...t, `Team ${String.fromCharCode(65 + t.length)}`]);
  const updateName = (
    arr: string[],
    idx: number,
    val: string,
    setter: Dispatch<SetStateAction<string[]>>
  ) => {
    const next = [...arr];
    next[idx] = val;
    setter(next);
  };
  const removeName = (
    arr: string[],
    idx: number,
    setter: Dispatch<SetStateAction<string[]>>
  ) => {
    setter(arr.filter((_, i) => i !== idx));
  };

  const handleStart = useCallback(() => {
    let participants: Omit<Participant, 'score'>[];
    if (mode === 'individual') {
      participants = playerNames.filter(Boolean).map((name, i) => ({
        id: uuidv4(),
        name: name.trim() || `Player ${i + 1}`,
        type: 'individual' as const,
        color: COLORS[i % COLORS.length],
      }));
    } else if (mode === 'team') {
      participants = teamNames.filter(Boolean).map((name, i) => ({
        id: uuidv4(),
        name: name.trim() || `Team ${i + 1}`,
        type: 'team' as const,
        color: COLORS[i % COLORS.length],
      }));
    } else {
      participants = [{ id: uuidv4(), name: 'Self', type: 'individual', color: COLORS[0] }];
    }
    startSession(mode, participants);
  }, [mode, playerNames, teamNames, startSession]);

  return (
    <div className={styles.root}>
      <div className={styles.card}>
        <button className={styles.backBtn} onClick={unloadPackage}>
          ← Back
        </button>
        <h1 className={styles.title}>Select Game Mode</h1>
        {quiz && <p className={styles.quizTitle}>&ldquo;{quiz.title}&rdquo;</p>}

        <div className={styles.modes}>
          {availableModes.includes('individual') && (
            <button
              className={`${styles.modeCard} ${mode === 'individual' ? styles.modeActive : ''}`}
              onClick={() => setMode('individual')}
            >
              <span className={styles.modeIcon}>👤</span>
              <span className={styles.modeName}>Individual</span>
              <span className={styles.modeDesc}>One or more players take turns</span>
            </button>
          )}
          {availableModes.includes('team') && (
            <button
              className={`${styles.modeCard} ${mode === 'team' ? styles.modeActive : ''}`}
              onClick={() => setMode('team')}
            >
              <span className={styles.modeIcon}>👥</span>
              <span className={styles.modeName}>Team</span>
              <span className={styles.modeDesc}>Compete as teams</span>
            </button>
          )}
          {availableModes.includes('self_paced') && (
            <button
              className={`${styles.modeCard} ${mode === 'self_paced' ? styles.modeActive : ''}`}
              onClick={() => setMode('self_paced')}
            >
              <span className={styles.modeIcon}>📖</span>
              <span className={styles.modeName}>Self-Paced</span>
              <span className={styles.modeDesc}>Go at your own pace</span>
            </button>
          )}
        </div>

        {mode === 'individual' && (
          <div className={styles.participants}>
            <h3 className={styles.participantsLabel}>Players</h3>
            {playerNames.map((name, i) => (
              <div key={i} className={styles.participantRow}>
                <div
                  className={styles.colorDot}
                  style={{ background: COLORS[i % COLORS.length] }}
                />
                <input
                  className={styles.nameInput}
                  value={name}
                  onChange={(e) => updateName(playerNames, i, e.target.value, setPlayerNames)}
                  placeholder={`Player ${i + 1}`}
                />
                {playerNames.length > 1 && (
                  <button
                    className={styles.removeBtn}
                    onClick={() => removeName(playerNames, i, setPlayerNames)}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
            {playerNames.length < 8 && (
              <button className={styles.addBtn} onClick={addPlayer}>
                + Add Player
              </button>
            )}
          </div>
        )}

        {mode === 'team' && (
          <div className={styles.participants}>
            <h3 className={styles.participantsLabel}>Teams</h3>
            {teamNames.map((name, i) => (
              <div key={i} className={styles.participantRow}>
                <div
                  className={styles.colorDot}
                  style={{ background: COLORS[i % COLORS.length] }}
                />
                <input
                  className={styles.nameInput}
                  value={name}
                  onChange={(e) => updateName(teamNames, i, e.target.value, setTeamNames)}
                  placeholder={`Team ${i + 1}`}
                />
                {teamNames.length > 2 && (
                  <button
                    className={styles.removeBtn}
                    onClick={() => removeName(teamNames, i, setTeamNames)}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
            {teamNames.length < 6 && (
              <button className={styles.addBtn} onClick={addTeam}>
                + Add Team
              </button>
            )}
          </div>
        )}

        <button className={styles.startBtn} onClick={handleStart}>
          Start Game →
        </button>
      </div>
    </div>
  );
}

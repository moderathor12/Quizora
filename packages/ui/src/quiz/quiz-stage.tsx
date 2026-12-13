import type { ReactNode } from 'react';
import { ClockIcon } from '../icons';
import { Badge, Card, ProgressIndicator } from '../components/surfaces';

export interface QuizTimerProps {
  remainingSeconds: number;
  totalSeconds: number;
  paused?: boolean;
  variant?: 'bar' | 'pill' | 'ring';
}

export function QuizTimer({
  remainingSeconds,
  totalSeconds,
  paused = false,
  variant = 'bar',
}: QuizTimerProps) {
  const safeRemaining = Math.max(0, Math.ceil(remainingSeconds));
  const isWarning = !paused && totalSeconds > 0 && safeRemaining <= 5;
  const tone = isWarning ? 'danger' : 'accent';

  if (variant === 'ring') {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <ProgressIndicator
          value={remainingSeconds}
          max={totalSeconds || 1}
          variant="ring"
          tone={tone}
          ariaLabel="Question timer"
        />
        <span
          className="q-tabular"
          style={{
            fontWeight: 700,
            fontSize: 'var(--text-md, 16px)',
            color: isWarning ? 'var(--color-danger)' : 'var(--color-text-primary)',
          }}
        >
          {paused ? 'Paused' : `${safeRemaining}s`}
        </span>
      </div>
    );
  }

  if (variant === 'pill') {
    return (
      <Badge variant={isWarning ? 'danger' : 'accent'} size="md" className="q-tabular">
        <ClockIcon size={14} />
        <span>{paused ? 'Paused' : `${safeRemaining}s`}</span>
      </Badge>
    );
  }

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <ProgressIndicator
        value={remainingSeconds}
        max={totalSeconds || 1}
        variant="linear"
        tone={tone}
        ariaLabel="Question timer"
      />
      <div
        className="q-tabular"
        style={{
          textAlign: 'center',
          fontWeight: 800,
          fontSize: 'var(--text-xl, 24px)',
          color: isWarning ? 'var(--color-danger)' : 'var(--color-accent-hover)',
        }}
      >
        {paused ? 'Paused' : `${safeRemaining}s`}
      </div>
    </div>
  );
}

export interface ScoreDisplayProps {
  name: string;
  score: number;
  delta?: number;
  color?: string;
  variant?: 'compact' | 'badge';
}

export function ScoreDisplay({
  name,
  score,
  delta,
  color = 'var(--color-accent)',
  variant = 'compact',
}: ScoreDisplayProps) {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: variant === 'badge' ? '4px 10px' : '2px 4px',
        borderRadius: 'var(--radius-full)',
        backgroundColor: variant === 'badge' ? 'var(--color-bg-subtle)' : 'transparent',
        border: variant === 'badge' ? '1px solid var(--color-border)' : 'none',
        fontSize: 'var(--text-sm, 13px)',
      }}
    >
      <span
        style={{
          width: 10,
          height: 10,
          borderRadius: '50%',
          backgroundColor: color,
          flexShrink: 0,
        }}
      />
      <span style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>{name}</span>
      <span className="q-tabular" style={{ fontWeight: 700, color: 'var(--color-accent-hover)' }}>
        {score.toLocaleString()} pts
      </span>
      {delta !== undefined && delta > 0 && (
        <Badge variant="success" className="q-tabular">
          +{delta}
        </Badge>
      )}
    </div>
  );
}

export interface LeaderboardEntry {
  id: string;
  rank: number;
  name: string;
  score: number;
  accuracyPercent?: number;
  color?: string;
}

export interface LeaderboardProps {
  entries: LeaderboardEntry[];
  title?: string;
  variant?: 'intermission' | 'final';
}

export function Leaderboard({
  entries,
  title = 'Leaderboard',
  variant = 'intermission',
}: LeaderboardProps) {
  const sorted = [...entries].sort((a, b) => a.rank - b.rank || b.score - a.score);

  return (
    <Card padding="lg" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2
        style={{
          margin: 0,
          fontFamily: 'var(--font-display)',
          fontSize: 'var(--text-lg, 20px)',
          textAlign: 'center',
        }}
      >
        {title}
      </h2>
      <ol
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {sorted.map((entry) => {
          const isFirst = entry.rank === 1;
          return (
            <li
              key={entry.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                border: `1px solid ${isFirst ? 'var(--color-warning)' : 'var(--color-border)'}`,
                backgroundColor: isFirst ? 'var(--color-warning-bg)' : 'var(--color-bg-subtle)',
              }}
            >
              <span
                className="q-tabular"
                style={{
                  fontWeight: 700,
                  minWidth: 24,
                  color: isFirst ? 'var(--color-warning)' : 'var(--color-text-secondary)',
                }}
              >
                #{entry.rank}
              </span>
              {entry.color && (
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    backgroundColor: entry.color,
                    flexShrink: 0,
                  }}
                />
              )}
              <span style={{ flex: 1, fontWeight: 600 }}>{entry.name}</span>
              {variant === 'final' && entry.accuracyPercent !== undefined && (
                <Badge variant="accent" className="q-tabular">
                  {entry.accuracyPercent}%
                </Badge>
              )}
              <span
                className="q-tabular"
                style={{ fontWeight: 700, color: 'var(--color-accent-hover)' }}
              >
                {entry.score.toLocaleString()} pts
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

export interface QuizResultCardProps {
  quizTitle: string;
  subtitle?: string;
  entries: LeaderboardEntry[];
  breakdown?: ReactNode;
  actions?: ReactNode;
}

export function QuizResultCard({
  quizTitle,
  subtitle,
  entries,
  breakdown,
  actions,
}: QuizResultCardProps) {
  return (
    <Card padding="lg" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ textAlign: 'center' }}>
        <h1
          style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 'var(--text-xl, 24px)' }}
        >
          {quizTitle}
        </h1>
        {subtitle && (
          <p
            style={{
              margin: '4px 0 0',
              fontSize: 'var(--text-sm, 13px)',
              color: 'var(--color-text-secondary)',
            }}
          >
            {subtitle}
          </p>
        )}
      </div>
      <Leaderboard entries={entries} title="Final Standings" variant="final" />
      {breakdown}
      {actions && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{actions}</div>}
    </Card>
  );
}

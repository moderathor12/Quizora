import { X } from 'lucide-react';
import type { GameMode, QuizThemeId } from '@quizora/quiz-schema';
import { QUIZ_THEME_LIST } from '@quizora/shared-types';
import { useEditorStore } from '../../app/editor-store';
import { MediaUploader } from './MediaUploader';

interface QuizSettingsPanelProps {
  open: boolean;
  onClose: () => void;
}

const GAME_MODES: { id: GameMode; label: string }[] = [
  { id: 'individual', label: 'Individual Mode' },
  { id: 'team', label: 'Team Mode' },
  { id: 'self_paced', label: 'Self-paced Mode' },
];

export function QuizSettingsPanel({ open, onClose }: QuizSettingsPanelProps) {
  const { quiz, updateQuizMeta, updateSettings, attachMediaAsset, detachMediaAsset } =
    useEditorStore();

  if (!open || !quiz) return null;

  const currentThemeId: QuizThemeId = quiz.settings.theme?.id ?? 'classic_blue';

  const toggleGameMode = (mode: GameMode) => {
    const current = quiz.settings.availableGameModes;
    const next = current.includes(mode) ? current.filter((m) => m !== mode) : [...current, mode];
    if (next.length === 0) return; // Keep at least one mode
    updateSettings({ availableGameModes: next });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quiz Settings"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--color-overlay)',
        display: 'flex',
        justifyContent: 'flex-end',
        zIndex: 'var(--z-modal)',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 480,
          height: '100%',
          background: 'var(--color-surface)',
          borderLeft: '1px solid var(--color-border)',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--shadow-xl)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 'var(--space-4) var(--space-5)',
            borderBottom: '1px solid var(--color-border)',
          }}
        >
          <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 600 }}>Quiz Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            style={{
              border: 'none',
              background: 'none',
              color: 'var(--color-text-secondary)',
              padding: 4,
              borderRadius: 'var(--radius-sm)',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 'var(--space-5)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-5)',
          }}
        >
          {/* Metadata */}
          <label style={fieldStyle}>
            <span style={labelStyle}>Title</span>
            <input
              style={inputStyle}
              value={quiz.title}
              onChange={(e) => updateQuizMeta({ title: e.target.value })}
            />
          </label>

          <label style={fieldStyle}>
            <span style={labelStyle}>Description</span>
            <textarea
              style={{ ...inputStyle, resize: 'vertical' }}
              rows={3}
              value={quiz.description ?? ''}
              placeholder="Describe what students will learn…"
              onChange={(e) => updateQuizMeta({ description: e.target.value })}
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
            <label style={fieldStyle}>
              <span style={labelStyle}>Author</span>
              <input
                style={inputStyle}
                value={quiz.author ?? ''}
                placeholder="Teacher name"
                onChange={(e) => updateQuizMeta({ author: e.target.value })}
              />
            </label>

            <label style={fieldStyle}>
              <span style={labelStyle}>Quiz Content Language</span>
              <select
                style={inputStyle}
                value={quiz.language}
                onChange={(e) => {
                  updateQuizMeta({ language: e.target.value });
                  updateSettings({ language: e.target.value });
                }}
              >
                <option value="en">English (en)</option>
                <option value="az">Azerbaijani (az)</option>
                <option value="tr">Turkish (tr)</option>
                <option value="ru">Russian (ru)</option>
                <option value="other">Other (UTF-8)</option>
              </select>
            </label>
          </div>

          <MediaUploader
            quizId={quiz.id}
            mediaId={quiz.coverMediaId}
            accept="image/*"
            label="Cover Image"
            onAttach={(asset) => attachMediaAsset(asset, { kind: 'cover' })}
            onRemove={() => detachMediaAsset({ kind: 'cover' })}
          />

          <div style={dividerStyle} />

          {/* Theme Picker */}
          <div style={fieldStyle}>
            <span style={labelStyle}>Presentation Theme</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-2)' }}>
              {QUIZ_THEME_LIST.map((theme) => {
                const selected = currentThemeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => updateSettings({ theme: { id: theme.id } })}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--space-2)',
                      padding: 'var(--space-2) var(--space-3)',
                      borderRadius: 'var(--radius-md)',
                      border: `2px solid ${selected ? 'var(--color-primary)' : 'var(--color-border)'}`,
                      background: theme.tokens.background,
                      color: theme.tokens.textPrimary,
                      textAlign: 'left',
                      fontSize: 'var(--font-size-xs)',
                      fontWeight: 600,
                    }}
                  >
                    <span
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: '50%',
                        background: theme.tokens.primary,
                        flexShrink: 0,
                      }}
                    />
                    <span>{theme.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={dividerStyle} />

          {/* Defaults */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
            <label style={fieldStyle}>
              <span style={labelStyle}>Default Timer (sec)</span>
              <input
                type="number"
                min={0}
                max={300}
                style={inputStyle}
                value={quiz.settings.defaultTimeLimitSeconds}
                onChange={(e) =>
                  updateSettings({
                    defaultTimeLimitSeconds: Math.max(0, parseInt(e.target.value, 10) || 0),
                  })
                }
              />
            </label>
            <label style={fieldStyle}>
              <span style={labelStyle}>Default Points</span>
              <input
                type="number"
                min={0}
                max={10000}
                step={100}
                style={inputStyle}
                value={quiz.settings.defaultPoints}
                onChange={(e) =>
                  updateSettings({
                    defaultPoints: Math.max(0, parseInt(e.target.value, 10) || 0),
                  })
                }
              />
            </label>
          </div>

          {/* Toggles */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <ToggleRow
              label="Shuffle questions"
              checked={quiz.settings.shuffleQuestions}
              onChange={(v) => updateSettings({ shuffleQuestions: v })}
            />
            <ToggleRow
              label="Shuffle answer options"
              checked={quiz.settings.shuffleAnswers}
              onChange={(v) => updateSettings({ shuffleAnswers: v })}
            />
            <ToggleRow
              label="Time-based bonus scoring"
              checked={quiz.settings.timeBonusScoring}
              onChange={(v) => updateSettings({ timeBonusScoring: v })}
            />
            <ToggleRow
              label="Show correct answer after reveal"
              checked={quiz.settings.showCorrectAnswer}
              onChange={(v) => updateSettings({ showCorrectAnswer: v })}
            />
            <ToggleRow
              label="Show explanation after reveal"
              checked={quiz.settings.showExplanation}
              onChange={(v) => updateSettings({ showExplanation: v })}
            />
            <ToggleRow
              label="Sound effects"
              checked={quiz.settings.soundEnabled}
              onChange={(v) => updateSettings({ soundEnabled: v })}
            />
          </div>

          <div style={dividerStyle} />

          {/* Available Game Modes */}
          <div style={fieldStyle}>
            <span style={labelStyle}>Available Game Modes in Viewer</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {GAME_MODES.map((m) => (
                <label
                  key={m.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 'var(--space-2)',
                    fontSize: 'var(--font-size-sm)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={quiz.settings.availableGameModes.includes(m.id)}
                    onChange={() => toggleGameMode(m.id)}
                  />
                  {m.label}
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontSize: 'var(--font-size-sm)',
        cursor: 'pointer',
      }}
    >
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

const fieldStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};

const labelStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-sm)',
  fontWeight: 500,
  color: 'var(--color-text-primary)',
};

const inputStyle: React.CSSProperties = {
  padding: 'var(--space-2) var(--space-3)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-md)',
  fontSize: 'var(--font-size-sm)',
  background: 'var(--color-background)',
  color: 'var(--color-text-primary)',
  width: '100%',
};

const dividerStyle: React.CSSProperties = {
  height: 1,
  background: 'var(--color-border)',
};

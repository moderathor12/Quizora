import type { ReactNode } from 'react';
import { AlertIcon, CheckIcon, PinIcon, XIcon } from '../icons';
import { Badge, Card } from '../components/surfaces';
import { IconButton } from '../components/buttons';

export interface QuizCardProps {
  title: string;
  questionCount: number;
  status: 'draft' | 'ready' | 'archived';
  updatedLabel: string;
  tags?: string[];
  pinned?: boolean;
  selected?: boolean;
  variant?: 'grid' | 'list';
  onOpen?: () => void;
  onTogglePin?: () => void;
  actions?: ReactNode;
}

export function QuizCard({
  title,
  questionCount,
  status,
  updatedLabel,
  tags = [],
  pinned = false,
  selected = false,
  variant = 'grid',
  onOpen,
  onTogglePin,
  actions,
}: QuizCardProps) {
  const statusVariant = status === 'ready' ? 'success' : status === 'draft' ? 'warning' : 'neutral';
  const isList = variant === 'list';

  return (
    <Card
      variant={selected ? 'selected' : 'interactive'}
      padding="md"
      onClick={onOpen}
      role="article"
      aria-label={title}
      style={{
        display: 'flex',
        flexDirection: isList ? 'row' : 'column',
        alignItems: isList ? 'center' : 'stretch',
        justifyContent: 'space-between',
        gap: isList ? 16 : 10,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: isList ? 'row' : 'column',
          gap: 8,
          flex: 1,
          minWidth: 0,
          alignItems: isList ? 'center' : 'flex-start',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Badge variant={statusVariant}>{status}</Badge>
          {pinned && <Badge variant="accent">Pinned</Badge>}
          {tags.map((tag) => (
            <Badge key={tag} variant="neutral">
              {tag}
            </Badge>
          ))}
        </div>
        <h3
          style={{
            margin: 0,
            fontFamily: 'var(--font-display)',
            fontSize: 'var(--text-md, 16px)',
            fontWeight: 600,
            color: 'var(--color-text-primary)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: isList ? 'nowrap' : undefined,
          }}
        >
          {title}
        </h3>
        <span
          className="q-tabular"
          style={{ fontSize: 'var(--text-xs, 11px)', color: 'var(--color-text-secondary)' }}
        >
          {questionCount} questions · {updatedLabel}
        </span>
      </div>
      {(onTogglePin || actions) && (
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
          onClick={(e) => e.stopPropagation()}
        >
          {onTogglePin && (
            <IconButton
              aria-label={pinned ? `Unpin ${title}` : `Pin ${title}`}
              aria-pressed={pinned}
              icon={<PinIcon size={15} />}
              onClick={onTogglePin}
              style={{ color: pinned ? 'var(--color-accent-hover)' : undefined }}
            />
          )}
          {actions}
        </div>
      )}
    </Card>
  );
}

export interface QuestionCardProps {
  index: number;
  typeLabel: string;
  validationError?: string | null;
  headerActions?: ReactNode;
  children: ReactNode;
  variant?: 'editor' | 'preview';
}

export function QuestionCard({
  index,
  typeLabel,
  validationError,
  headerActions,
  children,
  variant = 'editor',
}: QuestionCardProps) {
  return (
    <Card
      padding={variant === 'preview' ? 'lg' : 'md'}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            className="q-tabular"
            style={{ fontWeight: 700, fontSize: 'var(--text-base, 14px)' }}
          >
            Question {index + 1}
          </span>
          <Badge variant="neutral">{typeLabel}</Badge>
        </div>
        {headerActions}
      </div>

      {validationError && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--color-warning-bg)',
            color: 'var(--color-warning)',
            fontSize: 'var(--text-xs, 11px)',
            fontWeight: 600,
          }}
        >
          <AlertIcon size={14} />
          <span>{validationError}</span>
        </div>
      )}

      {children}
    </Card>
  );
}

export type AnswerOptionVariant = 'editor-single' | 'editor-multi' | 'stage-tile' | 'reveal';
export type AnswerOptionState = 'default' | 'selected' | 'correct' | 'incorrect' | 'dimmed';

export interface AnswerOptionProps {
  label: ReactNode;
  shortcutKey?: string;
  variant?: AnswerOptionVariant;
  state?: AnswerOptionState;
  disabled?: boolean;
  onClick?: () => void;
  trailing?: ReactNode;
}

export function AnswerOption({
  label,
  shortcutKey,
  variant = 'stage-tile',
  state = 'default',
  disabled = false,
  onClick,
  trailing,
}: AnswerOptionProps) {
  const isStage = variant === 'stage-tile' || variant === 'reveal';
  const borderColor =
    state === 'correct'
      ? 'var(--color-success)'
      : state === 'incorrect'
        ? 'var(--color-danger)'
        : state === 'selected'
          ? 'var(--color-accent)'
          : 'var(--color-border)';
  const backgroundColor =
    state === 'correct'
      ? 'var(--color-success-bg)'
      : state === 'incorrect'
        ? 'var(--color-danger-bg)'
        : state === 'selected'
          ? 'var(--color-accent-subtle)'
          : 'var(--color-bg-surface)';
  const textColor =
    state === 'correct'
      ? 'var(--color-success)'
      : state === 'incorrect'
        ? 'var(--color-danger)'
        : 'var(--color-text-primary)';

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={state === 'selected' ? true : undefined}
      onClick={onClick}
      className="q-focusable"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        width: '100%',
        padding: isStage ? '16px 18px' : '10px 12px',
        borderRadius: isStage ? 'var(--radius-lg)' : 'var(--radius-md)',
        border: `1.5px solid ${borderColor}`,
        backgroundColor,
        color: textColor,
        fontFamily: 'var(--font-ui)',
        fontSize: isStage ? 'var(--text-md, 16px)' : 'var(--text-base, 14px)',
        fontWeight: isStage ? 600 : 500,
        textAlign: 'left',
        cursor: disabled ? 'default' : 'pointer',
        opacity: state === 'dimmed' ? 0.5 : disabled ? 0.75 : 1,
        transition:
          'border-color var(--duration-fast) var(--ease-standard), background-color var(--duration-fast) var(--ease-standard)',
      }}
    >
      {shortcutKey && (
        <span
          style={{
            width: 24,
            height: 24,
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--color-bg-subtle)',
            color: 'var(--color-text-secondary)',
            fontFamily: 'var(--font-mono)',
            fontSize: 12,
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {shortcutKey}
        </span>
      )}
      {state === 'correct' && <CheckIcon size={16} />}
      {state === 'incorrect' && <XIcon size={16} />}
      <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
      {trailing}
    </button>
  );
}

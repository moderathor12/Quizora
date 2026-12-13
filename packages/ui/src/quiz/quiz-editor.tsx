import { useState, type ReactNode } from 'react';
import { ChevronDownIcon, GripIcon } from '../icons';
import { Badge } from '../components/surfaces';
import { Toolbar } from '../components/navigation';
import { Popover } from '../components/overlays';
import { Button } from '../components/buttons';

export interface NavigatorQuestionItem {
  id: string;
  label: string;
  typeCode: string;
  invalid?: boolean;
  answered?: boolean;
  dragging?: boolean;
}

export interface QuestionNavigatorProps {
  items: NavigatorQuestionItem[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onReorder?: (fromIndex: number, toIndex: number) => void;
  variant?: 'sidebar' | 'jump-bar';
  headerAction?: ReactNode;
}

export function QuestionNavigator({
  items,
  activeId,
  onSelect,
  onReorder,
  variant = 'sidebar',
  headerAction,
}: QuestionNavigatorProps) {
  const isJumpBar = variant === 'jump-bar';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        backgroundColor: 'var(--color-bg-surface)',
        borderRight: isJumpBar ? 'none' : '1px solid var(--color-border)',
        padding: isJumpBar ? '8px 12px' : 8,
      }}
    >
      {!isJumpBar && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '4px 4px 6px',
            borderBottom: '1px solid var(--color-border)',
          }}
        >
          <span
            className="q-tabular"
            style={{
              fontSize: 'var(--text-xs, 11px)',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: 'var(--color-text-muted)',
            }}
          >
            Questions ({items.length})
          </span>
          {headerAction}
        </div>
      )}
      <div
        role="list"
        aria-label="Question navigator"
        style={{
          display: 'flex',
          flexDirection: isJumpBar ? 'row' : 'column',
          flexWrap: isJumpBar ? 'wrap' : 'nowrap',
          gap: 4,
        }}
      >
        {items.map((item, idx) => {
          const isActive = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              role="listitem"
              aria-current={isActive ? 'step' : undefined}
              onClick={() => onSelect(item.id)}
              onKeyDown={(e) => {
                if (!onReorder || !e.altKey) return;
                if (e.key === 'ArrowUp' && idx > 0) {
                  e.preventDefault();
                  onReorder(idx, idx - 1);
                } else if (e.key === 'ArrowDown' && idx < items.length - 1) {
                  e.preventDefault();
                  onReorder(idx, idx + 1);
                }
              }}
              className="q-focusable"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: isJumpBar ? '6px 10px' : '8px 10px',
                borderRadius: 'var(--radius-md)',
                border: `1px ${item.dragging ? 'dashed' : 'solid'} ${
                  isActive
                    ? 'var(--color-accent)'
                    : item.invalid
                      ? 'var(--color-warning)'
                      : 'transparent'
                }`,
                backgroundColor: isActive ? 'var(--color-accent-subtle)' : 'transparent',
                color: 'var(--color-text-primary)',
                opacity: item.dragging ? 0.55 : 1,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: 'var(--text-sm, 13px)',
                width: isJumpBar ? undefined : '100%',
              }}
            >
              {!isJumpBar && onReorder && (
                <GripIcon size={13} style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
              )}
              <span
                className="q-tabular"
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 6,
                  backgroundColor: isActive
                    ? 'var(--color-accent)'
                    : item.answered
                      ? 'var(--color-success-bg)'
                      : 'var(--color-bg-subtle)',
                  color: isActive
                    ? '#FFFFFF'
                    : item.answered
                      ? 'var(--color-success)'
                      : 'var(--color-text-secondary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {idx + 1}
              </span>
              {!isJumpBar && (
                <>
                  <span
                    style={{
                      flex: 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.label}
                  </span>
                  <Badge variant="neutral">{item.typeCode}</Badge>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface QuizEditorToolbarProps {
  title: string;
  onTitleChange: (title: string) => void;
  saveStatus: 'saved' | 'saving' | 'unsaved' | 'error';
  saveStatusText: string;
  leftActions?: ReactNode;
  rightActions?: ReactNode;
}

export function QuizEditorToolbar({
  title,
  onTitleChange,
  saveStatus,
  saveStatusText,
  leftActions,
  rightActions,
}: QuizEditorToolbarProps) {
  const statusVariant =
    saveStatus === 'saved'
      ? 'success'
      : saveStatus === 'error'
        ? 'danger'
        : saveStatus === 'saving'
          ? 'warning'
          : 'neutral';

  return (
    <Toolbar
      variant="editor"
      ariaLabel="Quiz editor toolbar"
      left={leftActions}
      center={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
          <input
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            aria-label="Quiz title"
            placeholder="Quiz title…"
            className="q-focusable"
            style={{
              flex: 1,
              minWidth: 120,
              height: 32,
              padding: '0 8px',
              border: '1px solid transparent',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'transparent',
              color: 'var(--color-text-primary)',
              fontFamily: 'var(--font-display)',
              fontSize: 'var(--text-md, 16px)',
              fontWeight: 600,
            }}
          />
          <Badge variant={statusVariant} role="status" aria-live="polite">
            {saveStatusText}
          </Badge>
        </div>
      }
      right={rightActions}
    />
  );
}

export interface InspectorSection {
  id: string;
  title: string;
  content: ReactNode;
  defaultOpen?: boolean;
}

export interface QuizInspectorProps {
  title?: string;
  sections: InspectorSection[];
}

export function QuizInspector({ title = 'Inspector', sections }: QuizInspectorProps) {
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(sections.map((s) => [s.id, s.defaultOpen ?? true]))
  );

  return (
    <aside
      aria-label={title}
      style={{
        backgroundColor: 'var(--color-bg-surface)',
        borderLeft: '1px solid var(--color-border)',
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div
        style={{
          fontSize: 'var(--text-xs, 11px)',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: 'var(--color-text-muted)',
        }}
      >
        {title}
      </div>
      {sections.map((sec) => {
        const isOpen = openMap[sec.id] ?? true;
        return (
          <div key={sec.id} style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12 }}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenMap((prev) => ({ ...prev, [sec.id]: !isOpen }))}
              className="q-focusable"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                border: 'none',
                background: 'transparent',
                color: 'var(--color-text-primary)',
                fontSize: 'var(--text-sm, 13px)',
                fontWeight: 600,
                padding: '2px 0',
                cursor: 'pointer',
              }}
            >
              <span>{sec.title}</span>
              <ChevronDownIcon
                size={14}
                style={{
                  transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform var(--duration-fast) var(--ease-standard)',
                }}
              />
            </button>
            {isOpen && (
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {sec.content}
              </div>
            )}
          </div>
        );
      })}
    </aside>
  );
}

export interface QuestionTypeOption {
  type: string;
  label: string;
  description: string;
  icon?: ReactNode;
}

export const CANONICAL_QUESTION_TYPES: QuestionTypeOption[] = [
  {
    type: 'multiple_choice',
    label: 'Multiple Choice',
    description: '2–6 options, 1 correct answer',
  },
  { type: 'true_false', label: 'True / False', description: 'Binary statement check' },
  {
    type: 'multiple_select',
    label: 'Multiple Select',
    description: 'Multiple correct answers + partial credit',
  },
  {
    type: 'image_question',
    label: 'Image Question',
    description: 'Visual prompt with choice options',
  },
  {
    type: 'fill_in_the_blank',
    label: 'Fill in the Blank',
    description: 'Exact or normalized text match',
  },
  {
    type: 'matching_pairs',
    label: 'Matching Pairs',
    description: 'Connect 2–8 corresponding pairs',
  },
];

export interface QuestionTypeSelectorProps {
  onSelect: (type: string) => void;
  types?: QuestionTypeOption[];
  triggerLabel?: string;
  variant?: 'dropdown' | 'grid-modal';
}

export function QuestionTypeSelector({
  onSelect,
  types = CANONICAL_QUESTION_TYPES,
  triggerLabel = '+ Add Question',
  variant = 'dropdown',
}: QuestionTypeSelectorProps) {
  const [open, setOpen] = useState(false);

  const list = (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns:
          variant === 'grid-modal' ? 'repeat(auto-fit, minmax(200px, 1fr))' : '1fr',
        gap: 4,
      }}
    >
      {types.map((qt) => (
        <button
          key={qt.type}
          type="button"
          onClick={() => {
            onSelect(qt.type);
            setOpen(false);
          }}
          className="q-focusable"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            padding: '8px 10px',
            borderRadius: 'var(--radius-md)',
            border: variant === 'grid-modal' ? '1px solid var(--color-border)' : 'none',
            backgroundColor: 'transparent',
            color: 'var(--color-text-primary)',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 'var(--text-sm, 13px)',
              fontWeight: 600,
            }}
          >
            {qt.icon}
            {qt.label}
          </span>
          <span style={{ fontSize: 'var(--text-xs, 11px)', color: 'var(--color-text-secondary)' }}>
            {qt.description}
          </span>
        </button>
      ))}
    </div>
  );

  if (variant === 'grid-modal') return list;

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={(props) => (
        <Button variant="primary" size="sm" {...props}>
          {triggerLabel}
        </Button>
      )}
    >
      {list}
    </Popover>
  );
}

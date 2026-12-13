import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { XIcon } from '../icons';
import { IconButton } from './buttons';

export interface TooltipProps {
  content: string;
  children: ReactNode;
}

export function Tooltip({ content, children }: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const id = useId();

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVisible(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  return (
    <span
      style={{ position: 'relative', display: 'inline-flex' }}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setVisible(false);
      }}
      aria-describedby={visible ? id : undefined}
    >
      {children}
      {visible && (
        <span
          id={id}
          role="tooltip"
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 6px)',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '4px 8px',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: '#0F172A',
            color: '#FFFFFF',
            fontSize: 'var(--text-xs, 11px)',
            fontWeight: 500,
            whiteSpace: 'nowrap',
            zIndex: 'var(--z-tooltip)',
            pointerEvents: 'none',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          {content}
        </span>
      )}
    </span>
  );
}

export interface PopoverProps {
  trigger: (props: { onClick: () => void; 'aria-expanded': boolean }) => ReactNode;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'left' | 'right';
}

export function Popover({
  trigger,
  children,
  open: controlledOpen,
  onOpenChange,
  align = 'left',
}: PopoverProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen ?? internalOpen;
  const setOpen = (v: boolean) => {
    setInternalOpen(v);
    onOpenChange?.(v);
  };
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-block' }}>
      {trigger({ onClick: () => setOpen(!isOpen), 'aria-expanded': isOpen })}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: align === 'left' ? 0 : undefined,
            right: align === 'right' ? 0 : undefined,
            minWidth: 220,
            backgroundColor: 'var(--color-bg-surface)',
            border: '1px solid var(--color-border-strong)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-lg)',
            padding: 'var(--space-2)',
            zIndex: 'var(--z-dropdown)',
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export interface MenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface DropdownProps {
  trigger: ReactNode;
  items: MenuItem[];
  align?: 'left' | 'right';
}

export function Dropdown({ trigger, items, align = 'left' }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [focusIdx, setFocusIdx] = useState(0);

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusIdx((i) => (i + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusIdx((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setFocusIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setFocusIdx(items.length - 1);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align={align}
      trigger={(props) => (
        <span onClick={props.onClick} style={{ display: 'inline-flex' }}>
          {trigger}
        </span>
      )}
    >
      <div
        role="menu"
        onKeyDown={handleMenuKeyDown}
        style={{ display: 'flex', flexDirection: 'column', gap: 2 }}
      >
        {items.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            tabIndex={idx === focusIdx ? 0 : -1}
            onClick={() => {
              item.onSelect();
              setOpen(false);
            }}
            className="q-focusable"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 10px',
              borderRadius: 'var(--radius-md)',
              border: 'none',
              backgroundColor: 'transparent',
              color: item.danger ? 'var(--color-danger)' : 'var(--color-text-primary)',
              fontSize: 'var(--text-sm, 13px)',
              textAlign: 'left',
              cursor: item.disabled ? 'not-allowed' : 'pointer',
              opacity: item.disabled ? 'var(--opacity-disabled)' : 1,
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </Popover>
  );
}

export interface ContextMenuProps {
  items: MenuItem[];
  children: ReactNode;
}

export function ContextMenu({ items, children }: ContextMenuProps) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPos(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [pos]);

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        const maxX = typeof window !== 'undefined' ? window.innerWidth - 200 : e.clientX;
        const maxY =
          typeof window !== 'undefined' ? window.innerHeight - items.length * 36 - 16 : e.clientY;
        setPos({
          x: Math.max(8, Math.min(e.clientX, maxX)),
          y: Math.max(8, Math.min(e.clientY, maxY)),
        });
      }}
      onKeyDown={(e) => {
        if (e.shiftKey && e.key === 'F10') {
          e.preventDefault();
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          setPos({ x: rect.left + 16, y: rect.top + 16 });
        }
      }}
    >
      {children}
      {pos && (
        <div
          role="menu"
          style={{
            position: 'fixed',
            top: pos.y,
            left: pos.x,
            minWidth: 180,
            backgroundColor: 'var(--color-bg-surface)',
            border: '1px solid var(--color-border-strong)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-lg)',
            padding: 6,
            zIndex: 'var(--z-dropdown)',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                item.onSelect();
                setPos(null);
              }}
              className="q-focusable"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                backgroundColor: 'transparent',
                color: item.danger ? 'var(--color-danger)' : 'var(--color-text-primary)',
                fontSize: 'var(--text-sm, 13px)',
                textAlign: 'left',
                cursor: item.disabled ? 'not-allowed' : 'pointer',
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'default' | 'danger' | 'fullscreen';
}

const DIALOG_WIDTH: Record<'sm' | 'md' | 'lg', number> = { sm: 420, md: 560, lg: 840 };

export function Dialog({
  open,
  title,
  onClose,
  children,
  footer,
  size = 'md',
  variant = 'default',
}: DialogProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const isFs = variant === 'fullscreen';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'var(--color-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isFs ? 0 : 16,
        zIndex: 'var(--z-modal)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: isFs ? '100vw' : '100%',
          maxWidth: isFs ? '100vw' : DIALOG_WIDTH[size],
          height: isFs ? '100vh' : undefined,
          maxHeight: isFs ? '100vh' : '90vh',
          backgroundColor: 'var(--color-bg-surface)',
          color: 'var(--color-text-primary)',
          border: isFs
            ? 'none'
            : `1px solid ${variant === 'danger' ? 'var(--color-danger)' : 'var(--color-border-strong)'}`,
          borderRadius: isFs ? 0 : 'var(--radius-xl)',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <h3
            id={titleId}
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontSize: 'var(--text-lg, 20px)',
              fontWeight: 700,
            }}
          >
            {title}
          </h3>
          <IconButton aria-label="Close dialog" icon={<XIcon size={16} />} onClick={onClose} />
        </div>
        <div style={{ padding: '20px', overflowY: 'auto', flex: 1 }}>{children}</div>
        {footer && (
          <div
            style={{
              padding: '14px 20px',
              borderTop: '1px solid var(--color-border)',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 'var(--space-2, 8px)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

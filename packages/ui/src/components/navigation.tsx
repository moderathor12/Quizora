import type { ReactNode } from 'react';

export interface TabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  variant?: 'underline' | 'segmented';
  size?: 'sm' | 'md';
  ariaLabel?: string;
}

export function Tabs({
  items,
  activeId,
  onChange,
  variant = 'segmented',
  size = 'md',
  ariaLabel = 'Tabs',
}: TabsProps) {
  const handleKeyDown = (idx: number, e: React.KeyboardEvent) => {
    const enabled = items.filter((t) => !t.disabled);
    if (!enabled.length) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = items.slice(idx + 1).find((t) => !t.disabled) ?? enabled[0];
      onChange(next.id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev =
        [...items.slice(0, idx)].reverse().find((t) => !t.disabled) ?? enabled[enabled.length - 1];
      onChange(prev.id);
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(enabled[0].id);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(enabled[enabled.length - 1].id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: variant === 'segmented' ? 4 : 16,
        padding: variant === 'segmented' ? 3 : 0,
        borderRadius: variant === 'segmented' ? 'var(--radius-md)' : undefined,
        backgroundColor: variant === 'segmented' ? 'var(--color-bg-subtle)' : undefined,
        borderBottom: variant === 'underline' ? '1px solid var(--color-border)' : undefined,
      }}
    >
      {items.map((tab, idx) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={tab.disabled}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            className="q-focusable"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              height: size === 'sm' ? 26 : 30,
              padding: '0 10px',
              borderRadius: variant === 'segmented' ? 'var(--radius-sm)' : 0,
              border: 'none',
              borderBottom:
                variant === 'underline'
                  ? `2px solid ${active ? 'var(--color-accent)' : 'transparent'}`
                  : 'none',
              backgroundColor:
                variant === 'segmented' && active ? 'var(--color-bg-surface)' : 'transparent',
              color: active ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
              fontSize: 'var(--text-sm, 13px)',
              fontWeight: active ? 600 : 500,
              cursor: tab.disabled ? 'not-allowed' : 'pointer',
              opacity: tab.disabled ? 'var(--opacity-disabled)' : 1,
            }}
          >
            {tab.icon}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  onClick?: () => void;
}

export interface SidebarProps {
  header?: ReactNode;
  primaryAction?: ReactNode;
  items: SidebarNavItem[];
  footer?: ReactNode;
  collapsed?: boolean;
  ariaLabel?: string;
}

export function Sidebar({
  header,
  primaryAction,
  items,
  footer,
  collapsed = false,
  ariaLabel = 'Primary navigation',
}: SidebarProps) {
  return (
    <aside
      style={{
        width: collapsed ? 64 : 228,
        flexShrink: 0,
        backgroundColor: 'var(--color-bg-surface)',
        borderRight: '1px solid var(--color-border)',
        display: 'flex',
        flexDirection: 'column',
        padding: collapsed ? '12px 8px' : '14px 10px',
        gap: 'var(--space-2, 8px)',
        transition: 'width var(--duration-normal) var(--ease-standard)',
      }}
    >
      {header && <div>{header}</div>}
      {primaryAction && <div>{primaryAction}</div>}
      <nav
        aria-label={ariaLabel}
        style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}
      >
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={item.active ? 'page' : undefined}
            title={collapsed ? item.label : undefined}
            onClick={item.onClick}
            className="q-focusable"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: collapsed ? 'center' : 'flex-start',
              gap: 'var(--space-3, 12px)',
              height: 36,
              padding: collapsed ? '0' : '0 10px',
              borderRadius: 'var(--radius-md)',
              border: 'none',
              backgroundColor: item.active ? 'var(--color-accent-subtle)' : 'transparent',
              color: item.active ? 'var(--color-accent-hover)' : 'var(--color-text-secondary)',
              fontSize: 'var(--text-sm, 13px)',
              fontWeight: item.active ? 600 : 500,
              cursor: 'pointer',
              width: '100%',
              textAlign: 'left',
            }}
          >
            {item.icon}
            {!collapsed && <span>{item.label}</span>}
          </button>
        ))}
      </nav>
      {footer && (
        <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>{footer}</div>
      )}
    </aside>
  );
}

export interface ToolbarProps {
  left?: ReactNode;
  center?: ReactNode;
  right?: ReactNode;
  variant?: 'editor' | 'library' | 'stage';
  ariaLabel?: string;
}

export function Toolbar({
  left,
  center,
  right,
  variant = 'editor',
  ariaLabel = 'Toolbar',
}: ToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label={ariaLabel}
      style={{
        minHeight: 52,
        padding: '6px 16px',
        backgroundColor: variant === 'library' ? 'transparent' : 'var(--color-bg-surface)',
        borderBottom: variant === 'library' ? 'none' : '1px solid var(--color-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 'var(--space-3, 12px)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>{left}</div>
      {center && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
          {center}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>{right}</div>
    </div>
  );
}

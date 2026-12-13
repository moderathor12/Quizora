import type { HTMLAttributes, ReactNode } from 'react';

export type BadgeVariant = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
export type BadgeSize = 'sm' | 'md';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
}

function getBadgeColors(variant: BadgeVariant) {
  switch (variant) {
    case 'accent':
      return { bg: 'var(--color-accent-subtle)', fg: 'var(--color-accent-hover)' };
    case 'success':
      return { bg: 'var(--color-success-bg)', fg: 'var(--color-success)' };
    case 'warning':
      return { bg: 'var(--color-warning-bg)', fg: 'var(--color-warning)' };
    case 'danger':
      return { bg: 'var(--color-danger-bg)', fg: 'var(--color-danger)' };
    default:
      return { bg: 'var(--color-bg-subtle)', fg: 'var(--color-text-secondary)' };
  }
}

export function Badge({ variant = 'neutral', size = 'sm', children, style, ...rest }: BadgeProps) {
  const { bg, fg } = getBadgeColors(variant);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: size === 'sm' ? '2px 8px' : '4px 10px',
        borderRadius: 'var(--radius-full, 9999px)',
        backgroundColor: bg,
        color: fg,
        fontSize: size === 'sm' ? 'var(--text-xs, 11px)' : 'var(--text-sm, 13px)',
        fontWeight: 600,
        lineHeight: 1.4,
        whiteSpace: 'nowrap',
        ...style,
      }}
      {...rest}
    >
      {children}
    </span>
  );
}

export type CardVariant = 'default' | 'interactive' | 'selected';
export type CardPadding = 'sm' | 'md' | 'lg';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
}

const CARD_PAD: Record<CardPadding, string> = { sm: '12px', md: '16px', lg: '24px' };

export function Card({
  variant = 'default',
  padding = 'md',
  children,
  className = '',
  style,
  ...rest
}: CardProps) {
  return (
    <div
      className={`${variant === 'interactive' ? 'q-focusable' : ''} ${className}`.trim()}
      style={{
        backgroundColor:
          variant === 'selected' ? 'var(--color-accent-subtle)' : 'var(--color-bg-surface)',
        border: `1px solid ${variant === 'selected' ? 'var(--color-accent)' : 'var(--color-border)'}`,
        borderRadius: 'var(--radius-lg, 12px)',
        padding: CARD_PAD[padding],
        boxShadow: 'var(--shadow-sm)',
        cursor: variant === 'interactive' ? 'pointer' : undefined,
        transition:
          'border-color var(--duration-fast) var(--ease-standard), background-color var(--duration-fast) var(--ease-standard)',
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  variant?: 'default' | 'compact';
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = 'default',
}: EmptyStateProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: 'var(--space-3, 12px)',
        padding: variant === 'compact' ? '24px 16px' : '48px 24px',
        backgroundColor: 'var(--color-bg-surface)',
        border: '1px dashed var(--color-border-strong)',
        borderRadius: 'var(--radius-lg, 12px)',
      }}
    >
      {icon && <div style={{ color: 'var(--color-text-muted)' }}>{icon}</div>}
      <div
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 'var(--text-md, 16px)',
          fontWeight: 700,
          color: 'var(--color-text-primary)',
        }}
      >
        {title}
      </div>
      {description && (
        <p
          style={{
            margin: 0,
            maxWidth: 400,
            fontSize: 'var(--text-sm, 13px)',
            color: 'var(--color-text-secondary)',
          }}
        >
          {description}
        </p>
      )}
      {action && <div style={{ marginTop: 4 }}>{action}</div>}
    </div>
  );
}

export interface LoadingStateProps {
  variant?: 'skeleton' | 'spinner' | 'overlay';
  label?: string;
  rows?: number;
}

export function LoadingState({
  variant = 'spinner',
  label = 'Loading…',
  rows = 3,
}: LoadingStateProps) {
  if (variant === 'skeleton') {
    return (
      <div
        aria-busy="true"
        aria-label={label}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2, 8px)' }}
      >
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            style={{
              height: 44,
              borderRadius: 'var(--radius-md, 8px)',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1px solid var(--color-border)',
            }}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'var(--space-3, 12px)',
        padding: variant === 'overlay' ? 32 : 24,
        position: variant === 'overlay' ? 'fixed' : undefined,
        inset: variant === 'overlay' ? 0 : undefined,
        backgroundColor: variant === 'overlay' ? 'var(--color-overlay)' : undefined,
        zIndex: variant === 'overlay' ? 'var(--z-modal)' : undefined,
      }}
    >
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: '50%',
          border: '3px solid var(--color-border)',
          borderTopColor: 'var(--color-accent)',
        }}
      />
      <span style={{ fontSize: 'var(--text-sm, 13px)', color: 'var(--color-text-secondary)' }}>
        {label}
      </span>
    </div>
  );
}

export interface ProgressIndicatorProps {
  value: number;
  max?: number;
  variant?: 'linear' | 'ring';
  size?: 'sm' | 'md';
  tone?: 'accent' | 'warning' | 'danger' | 'success';
  ariaLabel?: string;
}

export function ProgressIndicator({
  value,
  max = 100,
  variant = 'linear',
  size = 'md',
  tone = 'accent',
  ariaLabel = 'Progress',
}: ProgressIndicatorProps) {
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  const color =
    tone === 'danger'
      ? 'var(--color-danger)'
      : tone === 'warning'
        ? 'var(--color-warning)'
        : tone === 'success'
          ? 'var(--color-success)'
          : 'var(--color-accent)';

  if (variant === 'ring') {
    const dim = size === 'sm' ? 28 : 44;
    const stroke = size === 'sm' ? 3 : 4;
    const r = (dim - stroke) / 2;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - pct / 100);
    return (
      <svg
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuenow={Math.round(value)}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        width={dim}
        height={dim}
        viewBox={`0 0 ${dim} ${dim}`}
      >
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={r}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={stroke}
        />
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${dim / 2} ${dim / 2})`}
        />
      </svg>
    );
  }

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      style={{
        width: '100%',
        height: size === 'sm' ? 4 : 6,
        backgroundColor: 'var(--color-border)',
        borderRadius: 'var(--radius-full)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          backgroundColor: color,
          transition: 'width var(--duration-fast) linear',
        }}
      />
    </div>
  );
}

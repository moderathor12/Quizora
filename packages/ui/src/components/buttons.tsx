import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const HEIGHT_BY_SIZE: Record<ButtonSize, number> = { sm: 28, md: 34, lg: 42 };
const PAD_BY_SIZE: Record<ButtonSize, string> = {
  sm: '0 10px',
  md: '0 14px',
  lg: '0 18px',
};
const FONT_BY_SIZE: Record<ButtonSize, string> = {
  sm: 'var(--text-sm, 13px)',
  md: 'var(--text-base, 14px)',
  lg: 'var(--text-md, 16px)',
};

function getVariantStyle(variant: ButtonVariant): CSSProperties {
  switch (variant) {
    case 'primary':
      return {
        backgroundColor: 'var(--color-accent, #1A73E8)',
        color: 'var(--color-text-on-accent, #FFFFFF)',
        borderColor: 'var(--color-accent, #1A73E8)',
      };
    case 'secondary':
      return {
        backgroundColor: 'var(--color-bg-surface, #1B1D23)',
        color: 'var(--color-text-primary, #F3F4F6)',
        borderColor: 'var(--color-border, #30333B)',
      };
    case 'ghost':
      return {
        backgroundColor: 'transparent',
        color: 'var(--color-text-secondary, #9CA3AF)',
        borderColor: 'transparent',
      };
    case 'danger':
      return {
        backgroundColor: 'var(--color-danger-bg, rgba(239,68,68,0.14))',
        color: 'var(--color-danger, #EF4444)',
        borderColor: 'var(--color-danger, #EF4444)',
      };
  }
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  children,
  className = '',
  style,
  type = 'button',
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`q-focusable ${className}`.trim()}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'var(--space-2, 8px)',
        height: HEIGHT_BY_SIZE[size],
        padding: PAD_BY_SIZE[size],
        width: fullWidth ? '100%' : undefined,
        borderRadius: 'var(--radius-md, 8px)',
        border: '1px solid transparent',
        fontFamily: 'var(--font-ui)',
        fontSize: FONT_BY_SIZE[size],
        fontWeight: 600,
        cursor: isDisabled ? 'not-allowed' : 'pointer',
        opacity: isDisabled ? 'var(--opacity-disabled, 0.45)' : 1,
        transition:
          'background-color var(--duration-fast, 140ms) var(--ease-standard), border-color var(--duration-fast, 140ms) var(--ease-standard), opacity var(--duration-fast, 140ms)',
        whiteSpace: 'nowrap',
        ...getVariantStyle(variant),
        ...style,
      }}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden="true"
          style={{
            width: 14,
            height: 14,
            borderRadius: '50%',
            border: '2px solid currentColor',
            borderTopColor: 'transparent',
            display: 'inline-block',
          }}
        />
      ) : (
        leftIcon
      )}
      {children}
      {!loading && rightIcon}
    </button>
  );
}

export type IconButtonVariant = 'ghost' | 'secondary' | 'danger';
export type IconButtonSize = 'sm' | 'md' | 'lg';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  icon: ReactNode;
}

const ICON_DIM: Record<IconButtonSize, number> = { sm: 28, md: 32, lg: 40 };

export function IconButton({
  variant = 'ghost',
  size = 'md',
  icon,
  disabled = false,
  className = '',
  style,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const dim = ICON_DIM[size];
  return (
    <button
      type={type}
      disabled={disabled}
      className={`q-focusable ${className}`.trim()}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: dim,
        height: dim,
        padding: 0,
        borderRadius: 'var(--radius-md, 8px)',
        border: '1px solid transparent',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 'var(--opacity-disabled, 0.45)' : 1,
        transition:
          'background-color var(--duration-fast, 140ms) var(--ease-standard), border-color var(--duration-fast, 140ms) var(--ease-standard)',
        ...getVariantStyle(variant),
        ...style,
      }}
      {...rest}
    >
      {icon}
    </button>
  );
}

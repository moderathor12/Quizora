import {
  useId,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  type ReactNode,
} from 'react';
import { SearchIcon, XIcon } from '../icons';

export type FieldSize = 'sm' | 'md' | 'lg';

const FIELD_HEIGHT: Record<FieldSize, number> = { sm: 28, md: 34, lg: 42 };

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  size?: FieldSize;
  leftAddon?: ReactNode;
}

export function Input({
  label,
  hint,
  error,
  size = 'md',
  leftAddon,
  id,
  className = '',
  style,
  disabled,
  ...rest
}: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-err`;
  const hintId = `${inputId}-hint`;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-1, 4px)',
        width: '100%',
      }}
    >
      {label && (
        <label
          htmlFor={inputId}
          style={{
            fontSize: 'var(--text-sm, 13px)',
            fontWeight: 600,
            color: 'var(--color-text-secondary)',
          }}
        >
          {label}
        </label>
      )}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--space-2, 8px)',
          height: FIELD_HEIGHT[size],
          padding: '0 10px',
          borderRadius: 'var(--radius-md, 8px)',
          border: `1px solid ${error ? 'var(--color-danger)' : 'var(--color-border)'}`,
          backgroundColor: 'var(--color-bg-subtle)',
          opacity: disabled ? 'var(--opacity-disabled, 0.45)' : 1,
        }}
      >
        {leftAddon}
        <input
          id={inputId}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={`q-focusable ${className}`.trim()}
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            border: 'none',
            background: 'transparent',
            color: 'var(--color-text-primary)',
            fontFamily: 'var(--font-ui)',
            fontSize: 'var(--text-base, 14px)',
            outline: 'none',
            ...style,
          }}
          {...rest}
        />
      </div>
      {error && (
        <span
          id={errorId}
          role="alert"
          style={{ fontSize: 'var(--text-xs, 11px)', color: 'var(--color-danger)' }}
        >
          {error}
        </span>
      )}
      {!error && hint && (
        <span
          id={hintId}
          style={{ fontSize: 'var(--text-xs, 11px)', color: 'var(--color-text-muted)' }}
        >
          {hint}
        </span>
      )}
    </div>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  size?: 'md' | 'lg';
}

export function Textarea({
  label,
  hint,
  error,
  size = 'md',
  id,
  className = '',
  style,
  disabled,
  ...rest
}: TextareaProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const errorId = `${fieldId}-err`;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-1, 4px)',
        width: '100%',
      }}
    >
      {label && (
        <label
          htmlFor={fieldId}
          style={{
            fontSize: 'var(--text-sm, 13px)',
            fontWeight: 600,
            color: 'var(--color-text-secondary)',
          }}
        >
          {label}
        </label>
      )}
      <textarea
        id={fieldId}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`q-focusable ${className}`.trim()}
        style={{
          minHeight: size === 'lg' ? 110 : 76,
          padding: '10px 12px',
          borderRadius: 'var(--radius-md, 8px)',
          border: `1px solid ${error ? 'var(--color-danger)' : 'var(--color-border)'}`,
          backgroundColor: 'var(--color-bg-subtle)',
          color: 'var(--color-text-primary)',
          fontFamily: 'var(--font-ui)',
          fontSize: 'var(--text-base, 14px)',
          lineHeight: '20px',
          resize: 'vertical',
          opacity: disabled ? 'var(--opacity-disabled, 0.45)' : 1,
          ...style,
        }}
        {...rest}
      />
      {error && (
        <span
          id={errorId}
          role="alert"
          style={{ fontSize: 'var(--text-xs, 11px)', color: 'var(--color-danger)' }}
        >
          {error}
        </span>
      )}
      {!error && hint && (
        <span style={{ fontSize: 'var(--text-xs, 11px)', color: 'var(--color-text-muted)' }}>
          {hint}
        </span>
      )}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  label?: string;
  options?: SelectOption[];
  error?: string;
  size?: 'sm' | 'md';
}

export function Select({
  label,
  options,
  error,
  size = 'md',
  id,
  children,
  className = '',
  style,
  disabled,
  ...rest
}: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-1, 4px)',
        width: '100%',
      }}
    >
      {label && (
        <label
          htmlFor={selectId}
          style={{
            fontSize: 'var(--text-sm, 13px)',
            fontWeight: 600,
            color: 'var(--color-text-secondary)',
          }}
        >
          {label}
        </label>
      )}
      <select
        id={selectId}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        className={`q-focusable ${className}`.trim()}
        style={{
          height: FIELD_HEIGHT[size],
          padding: '0 10px',
          borderRadius: 'var(--radius-md, 8px)',
          border: `1px solid ${error ? 'var(--color-danger)' : 'var(--color-border)'}`,
          backgroundColor: 'var(--color-bg-subtle)',
          color: 'var(--color-text-primary)',
          fontFamily: 'var(--font-ui)',
          fontSize: 'var(--text-base, 14px)',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 'var(--opacity-disabled, 0.45)' : 1,
          ...style,
        }}
        {...rest}
      >
        {options
          ? options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))
          : children}
      </select>
      {error && (
        <span
          role="alert"
          style={{ fontSize: 'var(--text-xs, 11px)', color: 'var(--color-danger)' }}
        >
          {error}
        </span>
      )}
    </div>
  );
}

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  shortcutHint?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
}

export function SearchField({
  value,
  onChange,
  placeholder = 'Search…',
  shortcutHint,
  ariaLabel = 'Search',
  size = 'md',
  disabled = false,
}: SearchFieldProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--space-2, 8px)',
        height: FIELD_HEIGHT[size],
        padding: '0 10px',
        borderRadius: 'var(--radius-md, 8px)',
        border: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-bg-surface)',
        width: '100%',
        opacity: disabled ? 'var(--opacity-disabled, 0.45)' : 1,
      }}
    >
      <SearchIcon size={15} style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
      <input
        type="search"
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault();
            onChange('');
          }
        }}
        className="q-focusable"
        style={{
          flex: 1,
          minWidth: 0,
          height: '100%',
          border: 'none',
          background: 'transparent',
          color: 'var(--color-text-primary)',
          fontFamily: 'var(--font-ui)',
          fontSize: 'var(--text-sm, 13px)',
          outline: 'none',
        }}
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="q-focusable"
          style={{
            border: 'none',
            background: 'transparent',
            color: 'var(--color-text-muted)',
            cursor: 'pointer',
            display: 'inline-flex',
            padding: 2,
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <XIcon size={14} />
        </button>
      ) : (
        shortcutHint && (
          <kbd
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              padding: '1px 6px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text-muted)',
            }}
          >
            {shortcutHint}
          </kbd>
        )
      )}
    </div>
  );
}

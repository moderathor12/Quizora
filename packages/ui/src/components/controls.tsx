import { useEffect, useId, useRef, type ReactNode } from 'react';
import { CheckIcon } from '../icons';

export interface CheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  id?: string;
}

export function Checkbox({
  checked,
  indeterminate = false,
  onChange,
  label,
  disabled = false,
  size = 'md',
  id,
}: CheckboxProps) {
  const autoId = useId();
  const boxId = id ?? autoId;
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  const dim = size === 'sm' ? 16 : 18;

  return (
    <label
      htmlFor={boxId}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--space-2, 8px)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 'var(--opacity-disabled, 0.45)' : 1,
        fontSize: 'var(--text-base, 14px)',
        color: 'var(--color-text-primary)',
        userSelect: 'none',
      }}
    >
      <span
        style={{
          position: 'relative',
          width: dim,
          height: dim,
          borderRadius: 'var(--radius-sm, 6px)',
          border: `1.5px solid ${checked || indeterminate ? 'var(--color-accent)' : 'var(--color-border-strong)'}`,
          backgroundColor:
            checked || indeterminate ? 'var(--color-accent)' : 'var(--color-bg-subtle)',
          color: 'var(--color-text-on-accent)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          transition:
            'background-color var(--duration-fast) var(--ease-standard), border-color var(--duration-fast)',
        }}
      >
        <input
          ref={inputRef}
          id={boxId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="q-focusable"
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0,
            margin: 0,
            cursor: 'inherit',
          }}
        />
        {indeterminate ? (
          <span style={{ width: 8, height: 2, backgroundColor: 'currentColor', borderRadius: 1 }} />
        ) : checked ? (
          <CheckIcon size={12} />
        ) : null}
      </span>
      {label && <span>{label}</span>}
    </label>
  );
}

export interface RadioProps {
  name?: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  label: ReactNode;
  description?: string;
  variant?: 'default' | 'card';
  disabled?: boolean;
}

export function Radio({
  name,
  value,
  checked,
  onChange,
  label,
  description,
  variant = 'default',
  disabled = false,
}: RadioProps) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      style={{
        display: 'flex',
        alignItems: variant === 'card' ? 'flex-start' : 'center',
        gap: 'var(--space-3, 12px)',
        padding: variant === 'card' ? '12px 14px' : '4px 0',
        borderRadius: variant === 'card' ? 'var(--radius-lg, 12px)' : undefined,
        border:
          variant === 'card'
            ? `1.5px solid ${checked ? 'var(--color-accent)' : 'var(--color-border)'}`
            : undefined,
        backgroundColor:
          variant === 'card'
            ? checked
              ? 'var(--color-accent-subtle)'
              : 'var(--color-bg-surface)'
            : undefined,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 'var(--opacity-disabled, 0.45)' : 1,
      }}
    >
      <input
        id={id}
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className="q-focusable"
        style={{ accentColor: 'var(--color-accent)', width: 16, height: 16, margin: 0 }}
      />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span
          style={{
            fontSize: 'var(--text-base, 14px)',
            fontWeight: 500,
            color: 'var(--color-text-primary)',
          }}
        >
          {label}
        </span>
        {description && (
          <span style={{ fontSize: 'var(--text-xs, 11px)', color: 'var(--color-text-secondary)' }}>
            {description}
          </span>
        )}
      </span>
    </label>
  );
}

export interface RadioGroupOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: RadioGroupOption[];
  variant?: 'default' | 'card';
}

export function RadioGroup({
  name,
  label,
  value,
  onChange,
  options,
  variant = 'default',
}: RadioGroupProps) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2, 8px)' }}
    >
      {options.map((opt) => (
        <Radio
          key={opt.value}
          name={name}
          value={opt.value}
          checked={value === opt.value}
          onChange={onChange}
          label={opt.label}
          description={opt.description}
          variant={variant}
          disabled={opt.disabled}
        />
      ))}
    </div>
  );
}

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  size = 'md',
}: SwitchProps) {
  const id = useId();
  const w = size === 'sm' ? 32 : 38;
  const h = size === 'sm' ? 18 : 22;
  const knob = size === 'sm' ? 14 : 16;
  const offset = size === 'sm' ? 2 : 3;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 'var(--space-3, 12px)',
        opacity: disabled ? 'var(--opacity-disabled, 0.45)' : 1,
      }}
    >
      {(label || description) && (
        <label
          htmlFor={id}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
        >
          {label && (
            <span
              style={{
                fontSize: 'var(--text-base, 14px)',
                fontWeight: 500,
                color: 'var(--color-text-primary)',
              }}
            >
              {label}
            </span>
          )}
          {description && (
            <span
              style={{ fontSize: 'var(--text-xs, 11px)', color: 'var(--color-text-secondary)' }}
            >
              {description}
            </span>
          )}
        </label>
      )}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label ?? 'Toggle'}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="q-focusable"
        style={{
          position: 'relative',
          width: w,
          height: h,
          padding: 0,
          borderRadius: 'var(--radius-full, 9999px)',
          border: `1px solid ${checked ? 'var(--color-accent)' : 'var(--color-border-strong)'}`,
          backgroundColor: checked ? 'var(--color-accent)' : 'var(--color-bg-subtle)',
          cursor: disabled ? 'not-allowed' : 'pointer',
          flexShrink: 0,
          transition: 'background-color var(--duration-fast) var(--ease-standard)',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: '50%',
            left: checked ? w - knob - offset - 1 : offset,
            transform: 'translateY(-50%)',
            width: knob,
            height: knob,
            borderRadius: '50%',
            backgroundColor: '#FFFFFF',
            transition: 'left var(--duration-fast) var(--ease-standard)',
          }}
        />
      </button>
    </div>
  );
}

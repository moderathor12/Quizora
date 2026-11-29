export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quizora-confirm-title"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'var(--color-overlay, rgba(15, 23, 42, 0.5))',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 400,
        padding: 16,
      }}
      onClick={onCancel}
    >
      <div
        style={{
          backgroundColor: 'var(--color-surface, #FFFFFF)',
          color: 'var(--color-text-primary, #0F172A)',
          border: '1px solid var(--color-border, #E2E8F0)',
          borderRadius: 12,
          padding: 24,
          maxWidth: 420,
          width: '100%',
          boxShadow: '0 20px 25px rgba(0, 0, 0, 0.1)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          id="quizora-confirm-title"
          style={{ margin: 0, fontSize: 18, fontWeight: 600 }}
        >
          {title}
        </h3>
        <p
          style={{
            marginTop: 8,
            marginBottom: 20,
            fontSize: 14,
            color: 'var(--color-text-secondary, #64748B)',
            lineHeight: 1.5,
          }}
        >
          {message}
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: '1px solid var(--color-border, #E2E8F0)',
              backgroundColor: 'var(--color-surface, #FFFFFF)',
              color: 'var(--color-text-primary, #0F172A)',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              backgroundColor: danger
                ? 'var(--color-error, #DC2626)'
                : 'var(--color-primary, #2459D6)',
              color: '#FFFFFF',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

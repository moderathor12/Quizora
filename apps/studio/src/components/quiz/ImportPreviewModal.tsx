import { CheckCircle2, AlertTriangle, X } from 'lucide-react';
import type { QuizxPackage, PackageValidationResult } from '@quizora/quizx-core';

interface ImportPreviewModalProps {
  pkg: QuizxPackage | null;
  validation: PackageValidationResult | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ImportPreviewModal({
  pkg,
  validation,
  onConfirm,
  onCancel,
}: ImportPreviewModalProps) {
  if (!validation) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import Preview"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--color-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 'var(--z-modal)',
        padding: 16,
      }}
      onClick={onCancel}
    >
      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-xl)',
          maxWidth: 480,
          width: '100%',
          padding: 'var(--space-6)',
          boxShadow: 'var(--shadow-xl)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-4)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 600 }}>
            {validation.valid ? 'Import .quizx Package' : 'Invalid .quizx Package'}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            style={{ border: 'none', background: 'none', color: 'var(--color-text-secondary)' }}
          >
            <X size={18} />
          </button>
        </div>

        {validation.valid && pkg ? (
          <>
            <div
              style={{
                padding: 'var(--space-4)',
                borderRadius: 'var(--radius-md)',
                background: 'var(--color-background)',
                border: '1px solid var(--color-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--space-2)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  color: 'var(--color-success)',
                  fontWeight: 600,
                  fontSize: 13,
                }}
              >
                <CheckCircle2 size={16} /> Package verified (v{pkg.manifest.formatVersion})
              </div>
              <h3 style={{ fontSize: 'var(--font-size-md)' }}>{pkg.quiz.title}</h3>
              {pkg.quiz.description && (
                <p
                  style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}
                >
                  {pkg.quiz.description}
                </p>
              )}
              <div
                style={{
                  fontSize: 'var(--font-size-xs)',
                  color: 'var(--color-text-secondary)',
                  display: 'flex',
                  gap: 16,
                }}
              >
                <span>Questions: {pkg.quiz.questions.length}</span>
                <span>Media assets: {pkg.quiz.mediaAssets.length}</span>
                {pkg.quiz.author && <span>Author: {pkg.quiz.author}</span>}
              </div>
            </div>

            {validation.warnings.length > 0 && (
              <div
                style={{
                  padding: 'var(--space-3)',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-warning-bg)',
                  color: 'var(--color-warning)',
                  fontSize: 13,
                }}
              >
                {validation.warnings.map((w, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={14} /> {w.message}
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={onCancel} style={secondaryBtn}>
                Cancel
              </button>
              <button type="button" onClick={onConfirm} style={primaryBtn}>
                Save to My Quizzes
              </button>
            </div>
          </>
        ) : (
          <>
            <div
              style={{
                padding: 'var(--space-3)',
                borderRadius: 'var(--radius-md)',
                background: 'var(--color-error-bg)',
                color: 'var(--color-error)',
                fontSize: 13,
              }}
            >
              {validation.errors.map((err, idx) => (
                <div key={idx}>{err.message}</div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" onClick={onCancel} style={secondaryBtn}>
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const primaryBtn: React.CSSProperties = {
  padding: '8px 16px',
  borderRadius: 'var(--radius-md)',
  border: 'none',
  background: 'var(--color-primary)',
  color: '#FFFFFF',
  fontWeight: 600,
  fontSize: 'var(--font-size-sm)',
};

const secondaryBtn: React.CSSProperties = {
  padding: '8px 16px',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-border)',
  background: 'var(--color-surface)',
  color: 'var(--color-text-primary)',
  fontWeight: 500,
  fontSize: 'var(--font-size-sm)',
};

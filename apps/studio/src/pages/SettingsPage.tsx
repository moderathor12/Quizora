import { useEffect, useState } from 'react';
import type { AppLocale } from '@quizora/shared-types';
import { useI18nStore } from '../app/i18n-store';
import { getLocalProfile, saveLocalProfile } from '../services/preferences-service';

export function SettingsPage() {
  const { locale, setLocale, t } = useI18nStore();
  const [displayName, setDisplayName] = useState('Educator');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    void getLocalProfile().then((p) => setDisplayName(p.displayName));
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveLocalProfile({ displayName: displayName.trim() || 'Educator', language: locale });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div style={{ maxWidth: 680, margin: '0 auto' }}>
      <h1
        style={{
          fontSize: 'var(--font-size-2xl)',
          fontWeight: 'var(--font-weight-bold)',
          marginBottom: 'var(--space-6)',
        }}
      >
        {t.common.settings}
      </h1>
      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-xl)',
          padding: 'var(--space-6)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-6)',
        }}
      >
        {/* Interface Language */}
        <section>
          <h2
            style={{
              fontSize: 'var(--font-size-md)',
              fontWeight: 600,
              marginBottom: 'var(--space-3)',
            }}
          >
            {t.settings.language}
          </h2>
          <select
            value={locale}
            onChange={(e) => void setLocale(e.target.value as AppLocale)}
            style={inputStyle}
            aria-label={t.settings.language}
          >
            <option value="en">English (en)</option>
            <option value="az">Azərbaycan dili (az)</option>
          </select>
        </section>

        <div style={{ height: 1, background: 'var(--color-border)' }} />

        {/* Local Profile (Not a cloud account) */}
        <section>
          <h2
            style={{
              fontSize: 'var(--font-size-md)',
              fontWeight: 600,
              marginBottom: 'var(--space-2)',
            }}
          >
            {t.settings.localProfile}
          </h2>
          <p
            style={{
              fontSize: 'var(--font-size-xs)',
              color: 'var(--color-text-secondary)',
              marginBottom: 'var(--space-4)',
            }}
          >
            Stored only on this device. No sign-in or cloud account required.
          </p>
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'flex-end' }}
          >
            <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 'var(--font-size-sm)', fontWeight: 500 }}>
                {t.settings.displayName}
              </span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                style={inputStyle}
              />
            </label>
            <button
              type="submit"
              style={{
                padding: '9px 18px',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                background: 'var(--color-primary)',
                color: '#FFFFFF',
                fontWeight: 600,
                fontSize: 'var(--font-size-sm)',
              }}
            >
              {savedNotice ? t.common.saved : t.common.save}
            </button>
          </form>
        </section>

        <div style={{ height: 1, background: 'var(--color-border)' }} />

        {/* About & Storage Notice */}
        <section>
          <h2
            style={{
              fontSize: 'var(--font-size-md)',
              fontWeight: 600,
              marginBottom: 'var(--space-3)',
            }}
          >
            About Quizora Studio
          </h2>
          <dl
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-2)',
              fontSize: 'var(--font-size-sm)',
            }}
          >
            <div style={{ display: 'flex', gap: 'var(--space-4)' }}>
              <dt style={{ color: 'var(--color-text-secondary)', minWidth: 140 }}>Version</dt>
              <dd>1.0.0</dd>
            </div>
            <div style={{ display: 'flex', gap: 'var(--space-4)' }}>
              <dt style={{ color: 'var(--color-text-secondary)', minWidth: 140 }}>Storage</dt>
              <dd>Local (IndexedDB via Dexie)</dd>
            </div>
          </dl>
          <p
            style={{
              fontSize: 'var(--font-size-sm)',
              color: 'var(--color-text-secondary)',
              marginTop: 'var(--space-3)',
              lineHeight: 'var(--line-height-relaxed)',
            }}
          >
            {t.settings.storageNotice}
          </p>
        </section>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-md)',
  fontSize: 'var(--font-size-sm)',
  background: 'var(--color-background)',
  color: 'var(--color-text-primary)',
  width: '100%',
};

import { useEffect, useState } from 'react';
import { Image as ImageIcon, Music, Film, Trash2 } from 'lucide-react';
import type { MediaAssetRecord } from '../services/database';
import { getAllMediaRecords, deleteMediaRecord } from '../services/media-service';
import { useI18nStore } from '../app/i18n-store';

export function MediaLibraryPage() {
  const { t } = useI18nStore();
  const [records, setRecords] = useState<MediaAssetRecord[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const all = await getAllMediaRecords();
      setRecords(all);
      const nextUrls: Record<string, string> = {};
      for (const r of all) {
        if (r.type === 'image') {
          nextUrls[r.id] = URL.createObjectURL(new Blob([r.data], { type: r.mimeType }));
        }
      }
      setUrls(nextUrls);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => {
      Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this media asset from local storage?')) return;
    await deleteMediaRecord(id);
    setRecords((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <div style={{ marginBottom: 'var(--space-6)' }}>
        <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 700 }}>{t.nav.mediaLibrary}</h1>
        <p style={{ color: 'var(--color-text-secondary)', marginTop: 4 }}>
          All media files stored locally for your quizzes ({records.length} assets).
        </p>
      </div>

      {loading ? (
        <p style={{ color: 'var(--color-text-secondary)' }}>{t.common.loading}</p>
      ) : records.length === 0 ? (
        <div
          style={{
            padding: 'var(--space-16)',
            textAlign: 'center',
            background: 'var(--color-surface)',
            border: '2px dashed var(--color-border)',
            borderRadius: 'var(--radius-xl)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <ImageIcon size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
          <p>No media files uploaded yet. Attach images, audio, or video inside the Quiz Editor.</p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: 'var(--space-4)',
          }}
        >
          {records.map((rec) => (
            <div
              key={rec.id}
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-lg)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  height: 140,
                  background: 'var(--color-background)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                {rec.type === 'image' && urls[rec.id] ? (
                  <img
                    src={urls[rec.id]}
                    alt={rec.originalFilename}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : rec.type === 'audio' ? (
                  <Music size={36} style={{ color: 'var(--color-primary)', opacity: 0.6 }} />
                ) : (
                  <Film size={36} style={{ color: 'var(--color-primary)', opacity: 0.6 }} />
                )}
              </div>
              <div
                style={{ padding: 'var(--space-3)', display: 'flex', alignItems: 'center', gap: 8 }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    className="truncate"
                    style={{ fontSize: 'var(--font-size-sm)', fontWeight: 500 }}
                  >
                    {rec.originalFilename}
                  </div>
                  <div
                    style={{
                      fontSize: 'var(--font-size-xs)',
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    {rec.type.toUpperCase()} • {Math.round(rec.sizeBytes / 1024)} KB
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(rec.id)}
                  aria-label="Delete media asset"
                  style={{
                    border: 'none',
                    background: 'none',
                    color: 'var(--color-error)',
                    padding: 4,
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

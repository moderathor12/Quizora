import { useEffect, useRef, useState } from 'react';
import { Upload, Trash2, RefreshCw, Image as ImageIcon, Music, Film } from 'lucide-react';
import type { MediaAsset } from '@quizora/quiz-schema';
import {
  storeMediaFile,
  createMediaPreviewUrl,
  getMediaRecord,
} from '../../services/media-service';

interface MediaUploaderProps {
  quizId: string;
  mediaId?: string;
  accept?: string;
  label?: string;
  required?: boolean;
  onAttach: (asset: MediaAsset) => void;
  onRemove: () => void;
}

export function MediaUploader({
  quizId,
  mediaId,
  accept = 'image/*,audio/*,video/*',
  label = 'Media attachment',
  required = false,
  onAttach,
  onRemove,
}: MediaUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mediaInfo, setMediaInfo] = useState<{
    type: 'image' | 'audio' | 'video';
    filename: string;
    sizeBytes: number;
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    async function loadPreview() {
      if (!mediaId) {
        setPreviewUrl(null);
        setMediaInfo(null);
        return;
      }

      const [rec, url] = await Promise.all([
        getMediaRecord(mediaId),
        createMediaPreviewUrl(mediaId),
      ]);

      if (!active) {
        if (url) URL.revokeObjectURL(url);
        return;
      }

      createdUrl = url;
      setPreviewUrl(url);
      if (rec) {
        setMediaInfo({
          type: rec.type,
          filename: rec.originalFilename,
          sizeBytes: rec.sizeBytes,
        });
      }
    }

    void loadPreview();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [mediaId]);

  const handleFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const asset = await storeMediaFile(quizId, file);
      onAttach(asset);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load media file');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span
          style={{
            fontSize: 'var(--font-size-sm)',
            fontWeight: 500,
            color: 'var(--color-text-primary)',
          }}
        >
          {label} {required && <span style={{ color: 'var(--color-error)' }}>*</span>}
        </span>
        {mediaId && (
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button type="button" onClick={() => inputRef.current?.click()} style={actionBtnStyle}>
              <RefreshCw size={13} /> Replace
            </button>
            <button
              type="button"
              onClick={onRemove}
              style={{
                ...actionBtnStyle,
                color: 'var(--color-error)',
                borderColor: 'var(--color-error-border)',
              }}
            >
              <Trash2 size={13} /> Remove
            </button>
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = '';
        }}
      />

      {mediaId && previewUrl && mediaInfo ? (
        <div
          style={{
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-3)',
            background: 'var(--color-background)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-2)',
          }}
        >
          {mediaInfo.type === 'image' && (
            <img
              src={previewUrl}
              alt={mediaInfo.filename}
              style={{
                maxHeight: 220,
                objectFit: 'contain',
                borderRadius: 'var(--radius-sm)',
                margin: '0 auto',
              }}
            />
          )}
          {mediaInfo.type === 'audio' && (
            <audio controls src={previewUrl} style={{ width: '100%' }} />
          )}
          {mediaInfo.type === 'video' && (
            <video
              controls
              src={previewUrl}
              style={{ maxHeight: 220, width: '100%', borderRadius: 'var(--radius-sm)' }}
            />
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-2)',
              fontSize: 'var(--font-size-xs)',
              color: 'var(--color-text-secondary)',
            }}
          >
            {mediaInfo.type === 'image' && <ImageIcon size={13} />}
            {mediaInfo.type === 'audio' && <Music size={13} />}
            {mediaInfo.type === 'video' && <Film size={13} />}
            <span className="truncate">{mediaInfo.filename}</span>
            <span style={{ marginLeft: 'auto' }}>{formatBytes(mediaInfo.sizeBytes)}</span>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'var(--space-2)',
            padding: 'var(--space-6)',
            border: `2px dashed ${dragActive ? 'var(--color-primary)' : 'var(--color-border)'}`,
            borderRadius: 'var(--radius-lg)',
            background: dragActive ? 'var(--color-primary-subtle)' : 'var(--color-background)',
            cursor: 'pointer',
            textAlign: 'center',
            transition: 'border-color var(--transition-fast), background var(--transition-fast)',
          }}
        >
          <Upload size={22} style={{ color: 'var(--color-primary)', opacity: 0.8 }} />
          <span
            style={{
              fontSize: 'var(--font-size-sm)',
              fontWeight: 500,
              color: 'var(--color-text-primary)',
            }}
          >
            {uploading ? 'Storing media locally…' : 'Click or drag & drop a file'}
          </span>
          <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
            PNG, JPG, GIF, WEBP (10 MB) • MP3, WAV, OGG (50 MB) • MP4, WEBM (200 MB)
          </span>
        </div>
      )}

      {error && (
        <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-error)' }}>{error}</p>
      )}
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const actionBtnStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 8px',
  fontSize: 'var(--font-size-xs)',
  background: 'var(--color-surface)',
  color: 'var(--color-text-secondary)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  cursor: 'pointer',
};

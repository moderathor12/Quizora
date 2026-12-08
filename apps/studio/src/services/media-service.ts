import { v4 as uuidv4 } from 'uuid';
import {
  SUPPORTED_IMAGE_TYPES,
  SUPPORTED_AUDIO_TYPES,
  SUPPORTED_VIDEO_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  MAX_AUDIO_SIZE_BYTES,
  MAX_VIDEO_SIZE_BYTES,
  type MediaAsset,
  type MediaType,
} from '@quizora/quiz-schema';
import { db, type MediaAssetRecord } from './database';

// ─── Media Service ─────────────────────────────────────────────────────────────

export function detectMediaType(mimeType: string): MediaType | null {
  if (SUPPORTED_IMAGE_TYPES.includes(mimeType)) return 'image';
  if (SUPPORTED_AUDIO_TYPES.includes(mimeType)) return 'audio';
  if (SUPPORTED_VIDEO_TYPES.includes(mimeType)) return 'video';
  return null;
}

export function getMaxSizeForMediaType(type: MediaType): number {
  switch (type) {
    case 'image':
      return MAX_IMAGE_SIZE_BYTES;
    case 'audio':
      return MAX_AUDIO_SIZE_BYTES;
    case 'video':
      return MAX_VIDEO_SIZE_BYTES;
  }
}

export function getMediaSubdir(type: MediaType): string {
  switch (type) {
    case 'image':
      return 'images';
    case 'audio':
      return 'audio';
    case 'video':
      return 'videos';
  }
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function validateMediaFile(file: File): {
  valid: boolean;
  type?: MediaType;
  error?: string;
} {
  const type = detectMediaType(file.type);
  if (!type) {
    return {
      valid: false,
      error: `Unsupported file type "${file.type || 'unknown'}". Allowed: PNG, JPG, GIF, WEBP, MP3, OGG, WAV, AAC, MP4, WEBM.`,
    };
  }

  const maxSize = getMaxSizeForMediaType(type);
  if (file.size > maxSize) {
    const maxMb = Math.round(maxSize / (1024 * 1024));
    return {
      valid: false,
      error: `File "${file.name}" exceeds the ${maxMb} MB limit for ${type} files.`,
    };
  }

  return { valid: true, type };
}

export async function storeMediaFile(quizId: string, file: File): Promise<MediaAsset> {
  const check = validateMediaFile(file);
  if (!check.valid || !check.type) {
    throw new Error(check.error ?? 'Invalid media file');
  }

  const id = uuidv4();
  const safeName = sanitizeFilename(file.name || `${id}.bin`);
  const path = `assets/${getMediaSubdir(check.type)}/${id}_${safeName}`;
  const data = await file.arrayBuffer();

  const record: MediaAssetRecord = {
    id,
    quizId,
    type: check.type,
    mimeType: file.type,
    sizeBytes: file.size,
    originalFilename: file.name,
    data,
    createdAt: new Date().toISOString(),
  };

  await db.mediaAssets.put(record);

  return {
    id,
    type: check.type,
    path,
    mimeType: file.type,
    sizeBytes: file.size,
    originalFilename: file.name,
  };
}

export async function storeImportedMediaAsset(
  quizId: string,
  asset: MediaAsset,
  bytes: Uint8Array
): Promise<void> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  await db.mediaAssets.put({
    id: asset.id,
    quizId,
    type: asset.type,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    originalFilename: asset.originalFilename ?? asset.path.split('/').pop() ?? asset.id,
    data: copy.buffer,
    createdAt: new Date().toISOString(),
  });
}

export async function getMediaRecord(mediaId: string): Promise<MediaAssetRecord | undefined> {
  return db.mediaAssets.get(mediaId);
}

export async function getAllMediaRecords(): Promise<MediaAssetRecord[]> {
  return db.mediaAssets.toArray();
}

export async function getMediaRecordsForQuiz(quizId: string): Promise<MediaAssetRecord[]> {
  return db.mediaAssets.where('quizId').equals(quizId).toArray();
}

export async function deleteMediaRecord(mediaId: string): Promise<void> {
  await db.mediaAssets.delete(mediaId);
}

/**
 * Gather raw asset bytes for every MediaAsset declared in a quiz.
 */
export async function collectQuizAssetMap(
  mediaAssets: MediaAsset[]
): Promise<Map<string, Uint8Array>> {
  const map = new Map<string, Uint8Array>();

  for (const asset of mediaAssets) {
    const rec = await db.mediaAssets.get(asset.id);
    if (rec) {
      map.set(asset.path, new Uint8Array(rec.data));
    }
  }

  return map;
}

/**
 * Create a Blob URL from a stored media asset for safe local preview.
 * Caller is responsible for calling URL.revokeObjectURL when unmounting.
 */
export async function createMediaPreviewUrl(mediaId: string): Promise<string | null> {
  const rec = await db.mediaAssets.get(mediaId);
  if (!rec) return null;
  const blob = new Blob([rec.data], { type: rec.mimeType });
  return URL.createObjectURL(blob);
}

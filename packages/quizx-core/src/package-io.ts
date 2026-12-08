import JSZip from 'jszip';
import { Unzip, UnzipInflate, UnzipPassThrough } from 'fflate';
import type { Quiz } from '@quizora/quiz-schema';
import { validateQuiz, checkQuizReadiness, validateMediaAsset } from '@quizora/quiz-schema';
import {
  QUIZX_FORMAT_NAME,
  QUIZX_FORMAT_VERSION,
  QUIZX_CONTENT_FILE,
  QUIZX_MANIFEST_FILE,
  QUIZX_ASSETS_DIR,
  QUIZX_LIMITS,
  isSafePath,
  validateManifest,
  checkVersionCompatibility,
  ManifestSchema,
} from './manifest';
import type { Manifest, PackageValidationResult } from './manifest';

// ─── Checksum Helper ───────────────────────────────────────────────────────────

export async function computeSha256Hex(data: string): Promise<string | undefined> {
  if (typeof globalThis.crypto?.subtle?.digest !== 'function') {
    return undefined;
  }
  const encoded = new TextEncoder().encode(data);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ─── Package Reader ────────────────────────────────────────────────────────────

export interface QuizxPackage {
  manifest: Manifest;
  quiz: Quiz;
  /** Map of asset path -> binary bytes */
  assets: Map<string, Uint8Array>;
}

export interface ReadOptions {
  /** If true, skip asset extraction (faster for validation-only reads) */
  skipAssets?: boolean;
  /** Current viewer version for compatibility checks */
  viewerVersion?: string;
  /** Optional custom checksum verifier */
  checksumFn?: (data: string) => Promise<string | undefined>;
}

function hasZipEocd(bytes: Uint8Array): boolean {
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Read and validate a .quizx archive from an ArrayBuffer.
 * Performs security checks before parsing any content.
 */
export async function readQuizxPackage(
  buffer: ArrayBuffer,
  options: ReadOptions = {}
): Promise<{ package: QuizxPackage; validation: PackageValidationResult }> {
  const warnings: PackageValidationResult['warnings'] = [];

  // Size check
  if (buffer.byteLength > QUIZX_LIMITS.MAX_COMPRESSED_SIZE_BYTES) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'SIZE_EXCEEDED', message: 'Package exceeds maximum compressed size' }],
        warnings: [],
      },
    };
  }

  const bytes = new Uint8Array(buffer);
  // Minimum empty ZIP is 22 bytes (EOCD), standard ZIPs start with 'PK', and must have an EOCD record
  if (bytes.byteLength < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || !hasZipEocd(bytes)) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'INVALID_ZIP', message: 'File is not a valid ZIP archive' }],
        warnings: [],
      },
    };
  }

  const entriesMap = new Map<string, Uint8Array>();
  const seenPaths = new Set<string>();
  let entryCount = 0;
  let totalUncompressedBytes = 0;
  let abortedError: PackageValidationResult['errors'][number] | null = null;

  const unzipper = new Unzip();
  unzipper.register(UnzipPassThrough);
  unzipper.register(UnzipInflate);

  unzipper.onfile = (file) => {
    if (abortedError) return;

    entryCount += 1;
    if (entryCount > QUIZX_LIMITS.MAX_ENTRY_COUNT) {
      abortedError = { code: 'TOO_MANY_ENTRIES', message: 'Package contains too many files' };
      return;
    }

    const normalizedPath = file.name.replace(/\\/g, '/');

    if (seenPaths.has(normalizedPath)) {
      abortedError = {
        code: 'DUPLICATE_ENTRY',
        message: `Duplicate archive entry path: ${normalizedPath}`,
        path: normalizedPath,
      };
      return;
    }
    seenPaths.add(normalizedPath);

    // Directory entry: validate no traversal/null-bytes, skip decompression
    if (normalizedPath.endsWith('/')) {
      if (
        normalizedPath.includes('\0') ||
        normalizedPath.includes('../') ||
        normalizedPath.startsWith('/') ||
        normalizedPath.includes(':')
      ) {
        abortedError = {
          code: 'UNSAFE_PATH',
          message: `Unsafe archive entry path: ${file.name}`,
          path: file.name,
        };
      }
      return;
    }

    if (!isSafePath(normalizedPath)) {
      abortedError = {
        code: 'UNSAFE_PATH',
        message: `Unsafe archive entry path: ${file.name}`,
        path: file.name,
      };
      return;
    }

    const isJsonEntry =
      normalizedPath === QUIZX_MANIFEST_FILE || normalizedPath === QUIZX_CONTENT_FILE;
    const isAssetEntry = normalizedPath.startsWith(`${QUIZX_ASSETS_DIR}/`);

    if (options.skipAssets && isAssetEntry) {
      return;
    }

    if (!isJsonEntry && !isAssetEntry) {
      return;
    }

    const chunks: Uint8Array[] = [];
    let entryUncompressedBytes = 0;
    const compressedSize = file.size;

    file.ondata = (err, chunk, final) => {
      if (abortedError) return;

      if (err) {
        abortedError = { code: 'INVALID_ZIP', message: 'File is not a valid ZIP archive' };
        file.terminate();
        return;
      }

      entryUncompressedBytes += chunk.byteLength;
      totalUncompressedBytes += chunk.byteLength;

      if (isJsonEntry && entryUncompressedBytes > QUIZX_LIMITS.MAX_JSON_SIZE_BYTES) {
        abortedError = {
          code: normalizedPath === QUIZX_MANIFEST_FILE ? 'MANIFEST_READ_ERROR' : 'QUIZ_READ_ERROR',
          message: `Failed to read ${normalizedPath}: exceeds maximum JSON size`,
          path: normalizedPath,
        };
        file.terminate();
        return;
      }

      if (totalUncompressedBytes > QUIZX_LIMITS.MAX_UNCOMPRESSED_SIZE_BYTES) {
        abortedError = {
          code: 'UNCOMPRESSED_SIZE_EXCEEDED',
          message: 'Uncompressed archive exceeds maximum size',
        };
        file.terminate();
        return;
      }

      if (entryUncompressedBytes > QUIZX_LIMITS.COMPRESSION_RATIO_MIN_BYTES) {
        const denom = compressedSize !== undefined ? compressedSize : bytes.byteLength;
        if (denom === 0 || entryUncompressedBytes / denom > QUIZX_LIMITS.MAX_COMPRESSION_RATIO) {
          abortedError = {
            code: 'COMPRESSION_RATIO_EXCEEDED',
            message: `Archive entry ${normalizedPath} exceeds maximum compression ratio`,
            path: normalizedPath,
          };
          file.terminate();
          return;
        }
      }

      if (chunk.byteLength > 0) {
        chunks.push(chunk);
      }

      if (final) {
        const combined = new Uint8Array(entryUncompressedBytes);
        let offset = 0;
        for (const c of chunks) {
          combined.set(c, offset);
          offset += c.byteLength;
        }
        entriesMap.set(normalizedPath, combined);
      }
    };

    try {
      file.start();
    } catch {
      if (!abortedError) {
        abortedError = { code: 'INVALID_ZIP', message: 'File is not a valid ZIP archive' };
      }
    }
  };

  try {
    const CHUNK_SIZE = 64 * 1024;
    for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE) {
      if (abortedError) break;
      const end = Math.min(offset + CHUNK_SIZE, bytes.byteLength);
      const isFinal = end >= bytes.byteLength;
      unzipper.push(bytes.subarray(offset, end), isFinal);
    }
  } catch {
    if (!abortedError) {
      abortedError = { code: 'INVALID_ZIP', message: 'File is not a valid ZIP archive' };
    }
  }

  if (abortedError) {
    return {
      package: null as unknown as QuizxPackage,
      validation: { valid: false, errors: [abortedError], warnings },
    };
  }

  // Read manifest
  const manifestBytes = entriesMap.get(QUIZX_MANIFEST_FILE);
  if (!manifestBytes) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'MISSING_MANIFEST', message: 'manifest.json not found in package' }],
        warnings: [],
      },
    };
  }

  const decoder = new TextDecoder();
  const manifestText = decoder.decode(manifestBytes);

  let manifestData: unknown;
  try {
    manifestData = JSON.parse(manifestText) as unknown;
  } catch {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'MANIFEST_PARSE_ERROR', message: 'manifest.json is not valid JSON' }],
        warnings: [],
      },
    };
  }

  const manifestValidation = validateManifest(manifestData);
  if (!manifestValidation.valid) {
    return { package: null as unknown as QuizxPackage, validation: manifestValidation };
  }

  const manifest = ManifestSchema.parse(manifestData);

  // Version compatibility
  const compat = checkVersionCompatibility(manifest.formatVersion, QUIZX_FORMAT_VERSION);
  if (!compat.compatible) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [
          { code: 'VERSION_INCOMPATIBLE', message: compat.warnings[0] ?? 'Incompatible version' },
        ],
        warnings: [],
      },
    };
  }
  compat.warnings.forEach((w) => warnings.push({ code: 'VERSION_WARNING', message: w }));

  // Read quiz.json
  const quizBytes = entriesMap.get(QUIZX_CONTENT_FILE);
  if (!quizBytes) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'MISSING_QUIZ', message: `${QUIZX_CONTENT_FILE} not found in package` }],
        warnings: [],
      },
    };
  }

  const quizText = decoder.decode(quizBytes);

  // Verify checksum if present (fail closed if hashing is unavailable)
  if (manifest.checksum) {
    const hashFn = options.checksumFn ?? computeSha256Hex;
    const computed = await hashFn(quizText);
    if (!computed) {
      return {
        package: null as unknown as QuizxPackage,
        validation: {
          valid: false,
          errors: [
            {
              code: 'CHECKSUM_UNAVAILABLE',
              message: 'Cannot verify quiz.json checksum: SHA-256 hashing is unavailable',
            },
          ],
          warnings,
        },
      };
    }
    if (computed.toLowerCase() !== manifest.checksum.toLowerCase()) {
      return {
        package: null as unknown as QuizxPackage,
        validation: {
          valid: false,
          errors: [
            {
              code: 'CHECKSUM_MISMATCH',
              message: 'quiz.json integrity check failed (checksum mismatch)',
            },
          ],
          warnings,
        },
      };
    }
  }

  let quizData: unknown;
  try {
    quizData = JSON.parse(quizText) as unknown;
  } catch {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'QUIZ_PARSE_ERROR', message: 'quiz.json is not valid JSON' }],
        warnings: [],
      },
    };
  }

  const quizValidation = validateQuiz(quizData);
  if (!quizValidation.valid) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: quizValidation.errors.map((e) => ({
          code: 'QUIZ_SCHEMA_ERROR',
          message: e.message,
          path: e.path,
        })),
        warnings,
      },
    };
  }

  const quiz = quizData as Quiz;

  // Validate declared media asset metadata (MIME types and sizes)
  for (const asset of quiz.mediaAssets) {
    const assetCheck = validateMediaAsset(asset);
    if (!assetCheck.valid) {
      return {
        package: null as unknown as QuizxPackage,
        validation: {
          valid: false,
          errors: assetCheck.errors.map((e) => ({
            code: 'INVALID_MEDIA_ASSET',
            message: e.message,
            path: asset.path,
          })),
          warnings,
        },
      };
    }
  }

  // Extract assets (paths are already normalized with '/')
  const assets = new Map<string, Uint8Array>();
  if (!options.skipAssets) {
    for (const [path, data] of entriesMap.entries()) {
      if (!path.startsWith(`${QUIZX_ASSETS_DIR}/`)) continue;
      assets.set(path, data);
    }

    // Verify all media references in quiz exist in archive
    for (const asset of quiz.mediaAssets) {
      const normalizedAssetPath = asset.path.replace(/\\/g, '/');
      const fullPath = normalizedAssetPath.startsWith(`${QUIZX_ASSETS_DIR}/`)
        ? normalizedAssetPath
        : `${QUIZX_ASSETS_DIR}/${normalizedAssetPath}`;
      if (!assets.has(normalizedAssetPath) && !assets.has(fullPath)) {
        warnings.push({
          code: 'MISSING_ASSET',
          message: `Referenced asset not found in package: ${asset.path}`,
        });
      }
    }
  }

  return {
    package: { manifest, quiz, assets },
    validation: { valid: true, errors: [], warnings },
  };
}

// ─── Package Writer ────────────────────────────────────────────────────────────

export interface WriteOptions {
  /** SHA-256 checksum function (defaults to Web Crypto SHA-256 when available) */
  checksumFn?: (data: string) => Promise<string | undefined>;
  engineVersion?: string;
}

/**
 * Create a .quizx archive from a quiz and its assets.
 * Returns an ArrayBuffer suitable for download or disk persistence.
 */
export async function writeQuizxPackage(
  quiz: Quiz,
  assetMap: Map<string, Uint8Array>,
  options: WriteOptions = {}
): Promise<ArrayBuffer> {
  // Validate before writing
  const readinessCheck = checkQuizReadiness(quiz);
  if (!readinessCheck.valid) {
    throw new Error(
      `Quiz is not ready for export: ${readinessCheck.errors.map((e) => e.message).join('; ')}`
    );
  }

  const zip = new JSZip();
  const now = new Date().toISOString();

  const quizJson = JSON.stringify(quiz, null, 2);
  const hashFn = options.checksumFn ?? computeSha256Hex;
  const checksum = await hashFn(quizJson);

  const manifest: Manifest = {
    format: QUIZX_FORMAT_NAME,
    formatVersion: QUIZX_FORMAT_VERSION,
    packageId: quiz.id,
    title: quiz.title,
    author: quiz.author,
    description: quiz.description,
    createdAt: quiz.createdAt,
    exportedAt: now,
    engineVersion: options.engineVersion ?? '1.0.0',
    minimumViewerVersion: '1.0.0',
    contentFile: QUIZX_CONTENT_FILE,
    checksum,
    questionCount: quiz.questions.length,
    hasMedia: quiz.mediaAssets.length > 0,
  };

  zip.file(QUIZX_MANIFEST_FILE, JSON.stringify(manifest, null, 2));
  zip.file(QUIZX_CONTENT_FILE, quizJson);

  // Add assets
  for (const [assetPath, data] of assetMap.entries()) {
    const archivePath = assetPath.startsWith(`${QUIZX_ASSETS_DIR}/`)
      ? assetPath
      : `${QUIZX_ASSETS_DIR}/${assetPath}`;

    if (!isSafePath(archivePath)) {
      throw new Error(`Unsafe asset path: ${assetPath}`);
    }

    zip.file(archivePath, data);
  }

  return zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

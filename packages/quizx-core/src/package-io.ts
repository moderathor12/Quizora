import JSZip from 'jszip';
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

/**
 * Read and validate a .quizx archive from an ArrayBuffer.
 * Performs security checks before parsing any content.
 */
export async function readQuizxPackage(
  buffer: ArrayBuffer,
  options: ReadOptions = {}
): Promise<{ package: QuizxPackage; validation: PackageValidationResult }> {
  const errors: PackageValidationResult['errors'] = [];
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

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'INVALID_ZIP', message: 'File is not a valid ZIP archive' }],
        warnings: [],
      },
    };
  }

  // Entry count check
  const entries = Object.keys(zip.files);
  if (entries.length > QUIZX_LIMITS.MAX_ENTRY_COUNT) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'TOO_MANY_ENTRIES', message: 'Package contains too many files' }],
        warnings: [],
      },
    };
  }

  // Path safety checks
  for (const path of entries) {
    if (!zip.files[path].dir && !isSafePath(path)) {
      errors.push({
        code: 'UNSAFE_PATH',
        message: `Unsafe archive entry path: ${path}`,
        path,
      });
    }
  }

  if (errors.length > 0) {
    return { package: null as unknown as QuizxPackage, validation: { valid: false, errors, warnings } };
  }

  // Read manifest
  const manifestFile = zip.file(QUIZX_MANIFEST_FILE);
  if (!manifestFile) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'MISSING_MANIFEST', message: 'manifest.json not found in package' }],
        warnings: [],
      },
    };
  }

  let manifestText: string;
  try {
    manifestText = await manifestFile.async('text');
    if (manifestText.length > QUIZX_LIMITS.MAX_JSON_SIZE_BYTES) {
      throw new Error('Manifest too large');
    }
  } catch {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'MANIFEST_READ_ERROR', message: 'Failed to read manifest.json' }],
        warnings: [],
      },
    };
  }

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
  const compat = checkVersionCompatibility(manifest.formatVersion, options.viewerVersion);
  if (!compat.compatible) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'VERSION_INCOMPATIBLE', message: compat.warnings[0] ?? 'Incompatible version' }],
        warnings: [],
      },
    };
  }
  compat.warnings.forEach((w) => warnings.push({ code: 'VERSION_WARNING', message: w }));

  // Read quiz.json
  const quizFile = zip.file(QUIZX_CONTENT_FILE);
  if (!quizFile) {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'MISSING_QUIZ', message: `${QUIZX_CONTENT_FILE} not found in package` }],
        warnings: [],
      },
    };
  }

  let quizText: string;
  try {
    quizText = await quizFile.async('text');
    if (quizText.length > QUIZX_LIMITS.MAX_JSON_SIZE_BYTES) {
      throw new Error('quiz.json too large');
    }
  } catch {
    return {
      package: null as unknown as QuizxPackage,
      validation: {
        valid: false,
        errors: [{ code: 'QUIZ_READ_ERROR', message: 'Failed to read quiz.json' }],
        warnings: [],
      },
    };
  }

  // Verify checksum if present
  if (manifest.checksum) {
    const hashFn = options.checksumFn ?? computeSha256Hex;
    const computed = await hashFn(quizText);
    if (computed && computed !== manifest.checksum) {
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

  // Extract assets
  const assets = new Map<string, Uint8Array>();
  if (!options.skipAssets) {
    let totalUncompressed = 0;

    for (const [path, zipEntry] of Object.entries(zip.files)) {
      if (zipEntry.dir) continue;
      if (!path.startsWith(`${QUIZX_ASSETS_DIR}/`)) continue;

      const data = await zipEntry.async('uint8array');
      totalUncompressed += data.byteLength;

      if (totalUncompressed > QUIZX_LIMITS.MAX_UNCOMPRESSED_SIZE_BYTES) {
        return {
          package: null as unknown as QuizxPackage,
          validation: {
            valid: false,
            errors: [{ code: 'UNCOMPRESSED_SIZE_EXCEEDED', message: 'Uncompressed assets exceed maximum size' }],
            warnings,
          },
        };
      }

      assets.set(path, data);
    }

    // Verify all media references in quiz exist in archive
    for (const asset of quiz.mediaAssets) {
      const normalizedPath = asset.path.startsWith(`${QUIZX_ASSETS_DIR}/`)
        ? asset.path
        : `${QUIZX_ASSETS_DIR}/${asset.path}`;
      if (!assets.has(asset.path) && !assets.has(normalizedPath)) {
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

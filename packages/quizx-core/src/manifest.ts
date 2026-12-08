import { z } from 'zod';

// ─── .quizx Manifest Schema ────────────────────────────────────────────────────

/**
 * QUIZX FORMAT SPECIFICATION v1.0
 *
 * A .quizx file is a ZIP archive containing:
 *   manifest.json   — package metadata
 *   quiz.json       — the canonical quiz data
 *   assets/         — media files referenced by the quiz
 *     images/
 *     audio/
 *     videos/
 *
 * Major version changes are breaking and must be rejected by older Viewers.
 * Minor version changes are backward compatible.
 */

export const QUIZX_FORMAT_NAME = 'quizora-quizx';
export const QUIZX_FORMAT_VERSION_MAJOR = 1;
export const QUIZX_FORMAT_VERSION_MINOR = 0;
export const QUIZX_FORMAT_VERSION = `${QUIZX_FORMAT_VERSION_MAJOR}.${QUIZX_FORMAT_VERSION_MINOR}`;
export const QUIZX_CONTENT_FILE = 'quiz.json';
export const QUIZX_MANIFEST_FILE = 'manifest.json';
export const QUIZX_ASSETS_DIR = 'assets';

/** Hard limits to prevent ZIP bomb and resource exhaustion attacks */
export const QUIZX_LIMITS = {
  MAX_COMPRESSED_SIZE_BYTES: 500 * 1024 * 1024, // 500 MB
  MAX_UNCOMPRESSED_SIZE_BYTES: 1024 * 1024 * 1024, // 1 GB
  MAX_ENTRY_COUNT: 1000,
  MAX_PATH_LENGTH: 260,
  MAX_JSON_SIZE_BYTES: 10 * 1024 * 1024, // 10 MB per JSON file
  MAX_COMPRESSION_RATIO: 100,
  COMPRESSION_RATIO_MIN_BYTES: 1024 * 1024, // 1 MB
} as const;

export const ManifestSchema = z.object({
  format: z.literal(QUIZX_FORMAT_NAME),
  formatVersion: z.string().regex(/^\d+\.\d+$/, 'Must be major.minor format'),
  packageId: z.string().uuid(),
  title: z.string().min(1),
  author: z.string().optional(),
  description: z.string().optional(),
  createdAt: z.string().datetime(),
  exportedAt: z.string().datetime(),
  /** Version of Studio that created this package */
  engineVersion: z.string().default('1.0.0'),
  /** Minimum Viewer version required to open this package */
  minimumViewerVersion: z.string().default('1.0.0'),
  contentFile: z.literal(QUIZX_CONTENT_FILE),
  /** SHA-256 checksum of quiz.json content (hex string) */
  checksum: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
  questionCount: z.number().int().nonnegative(),
  hasMedia: z.boolean().default(false),
});

export type Manifest = z.infer<typeof ManifestSchema>;

// ─── Validation Result ─────────────────────────────────────────────────────────

export interface PackageValidationError {
  code: string;
  message: string;
  path?: string;
}

export interface PackageValidationResult {
  valid: boolean;
  errors: PackageValidationError[];
  warnings: PackageValidationWarning[];
}

export interface PackageValidationWarning {
  code: string;
  message: string;
}

// ─── Version Compatibility ─────────────────────────────────────────────────────

export interface VersionCompatibility {
  compatible: boolean;
  requiresMigration: boolean;
  warnings: string[];
}

export function checkVersionCompatibility(
  packageVersion: string,
  currentVersion: string = QUIZX_FORMAT_VERSION
): VersionCompatibility {
  const [pkgMajor, pkgMinor] = packageVersion.split('.').map(Number);
  const [curMajor, curMinor] = currentVersion.split('.').map(Number);

  if (pkgMajor !== curMajor) {
    return {
      compatible: false,
      requiresMigration: false,
      warnings: [
        `Package format version ${packageVersion} is incompatible with current version ${currentVersion}. Major version mismatch.`,
      ],
    };
  }

  const warnings: string[] = [];
  if (pkgMinor !== curMinor) {
    warnings.push(
      `Package minor version ${pkgMinor} differs from current ${curMinor}. Some features may not be available.`
    );
  }

  return {
    compatible: true,
    requiresMigration: (pkgMinor ?? 0) < (curMinor ?? 0),
    warnings,
  };
}

// ─── Path Safety ──────────────────────────────────────────────────────────────

const DANGEROUS_EXTENSIONS = [
  '.html',
  '.htm',
  '.js',
  '.mjs',
  '.exe',
  '.bat',
  '.cmd',
  '.ps1',
  '.sh',
  '.vbs',
];

/**
 * Validates that an archive entry path is safe.
 * Prevents path traversal attacks (e.g. ../../etc/passwd).
 */
export function isSafePath(entryPath: string): boolean {
  if (!entryPath) return false;
  if (entryPath.includes('\0')) return false;
  if (entryPath.length > QUIZX_LIMITS.MAX_PATH_LENGTH) return false;

  // Normalize separators
  const normalized = entryPath.replace(/\\/g, '/');

  // No directory traversal
  if (normalized.includes('../')) return false;
  if (normalized.startsWith('/')) return false;
  if (normalized.includes(':')) return false; // Windows drive letters

  const lower = normalized.toLowerCase();
  if (DANGEROUS_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return false;
  }

  // Must be within expected structure
  const allowedPrefixes = [
    QUIZX_MANIFEST_FILE,
    QUIZX_CONTENT_FILE,
    `${QUIZX_ASSETS_DIR}/images/`,
    `${QUIZX_ASSETS_DIR}/audio/`,
    `${QUIZX_ASSETS_DIR}/videos/`,
  ];

  return allowedPrefixes.some((prefix) => normalized === prefix || normalized.startsWith(prefix));
}

export function validateManifest(data: unknown): PackageValidationResult {
  const result = ManifestSchema.safeParse(data);
  if (result.success) {
    return { valid: true, errors: [], warnings: [] };
  }

  const errors: PackageValidationError[] = result.error.issues.map((issue) => ({
    code: 'MANIFEST_INVALID',
    message: issue.message,
    path: issue.path.join('.'),
  }));

  return { valid: false, errors, warnings: [] };
}

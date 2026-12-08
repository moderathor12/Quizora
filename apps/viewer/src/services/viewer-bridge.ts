import { invoke } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  readQuizxPackage,
  validateManifest,
  QUIZX_ASSETS_DIR,
  type QuizxPackage,
  type PackageValidationResult,
} from '@quizora/quizx-core';
import type { SessionResults } from '@quizora/game-core';
import {
  validateQuiz,
  validateMediaAsset,
  MAX_IMAGE_SIZE_BYTES,
  MAX_AUDIO_SIZE_BYTES,
  MAX_VIDEO_SIZE_BYTES,
  type Quiz,
} from '@quizora/quiz-schema';

// ─── Viewer Native / Offline Bridge ──────────────────────────────────────────

export interface RecentQuizEntry {
  packageId: string;
  title: string;
  author?: string;
  questionCount: number;
  filePath?: string;
  openedAt: string;
}

export interface StoredSessionSummary {
  id: string;
  packageId: string;
  quizTitle: string;
  gameMode: string;
  startedAt: string;
  completedAt: string;
  totalScore: number;
  participantCount: number;
  status: string;
}

export interface StoredSessionRecord {
  summary: StoredSessionSummary;
  results: SessionResults;
}

const RECENT_KEY = 'quizora_viewer_recent_quizzes';
const SESSIONS_KEY = 'quizora_viewer_sessions';
const LOCALE_KEY = 'quizora_viewer_locale';

export function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function getSavedLocale(): 'en' | 'az' {
  const val = localStorage.getItem(LOCALE_KEY);
  return val === 'az' ? 'az' : 'en';
}

export function saveLocale(locale: 'en' | 'az'): void {
  localStorage.setItem(LOCALE_KEY, locale);
}

// ─── Recent Quizzes ──────────────────────────────────────────────────────────

export function getRecentQuizzes(): RecentQuizEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as RecentQuizEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordRecentQuiz(quiz: Quiz, filePath?: string): void {
  const existing = getRecentQuizzes().filter((r) => r.packageId !== quiz.id);
  const next: RecentQuizEntry = {
    packageId: quiz.id,
    title: quiz.title,
    author: quiz.author,
    questionCount: quiz.questions.length,
    filePath,
    openedAt: new Date().toISOString(),
  };
  localStorage.setItem(RECENT_KEY, JSON.stringify([next, ...existing].slice(0, 12)));
}

// ─── Opening .quizx Packages ─────────────────────────────────────────────────

export interface OpenQuizxResult {
  package: QuizxPackage | null;
  validation: PackageValidationResult;
  filePath?: string;
}

interface RustOpenResponse {
  manifest: QuizxPackage['manifest'];
  quiz: Quiz;
  assetsBase64: Record<string, string>;
  warnings: PackageValidationResult['warnings'];
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function openQuizxByPath(path: string): Promise<OpenQuizxResult> {
  if (isTauriEnvironment()) {
    try {
      const resp = await invoke<RustOpenResponse>('open_quizx_file', { path });
      const warnings: PackageValidationResult['warnings'] = [...(resp.warnings ?? [])];

      const manifestValidation = validateManifest(resp.manifest);
      if (!manifestValidation.valid) {
        return {
          package: null,
          validation: {
            valid: false,
            errors: manifestValidation.errors,
            warnings: [...warnings, ...manifestValidation.warnings],
          },
          filePath: path,
        };
      }

      const quizValidation = validateQuiz(resp.quiz);
      if (!quizValidation.valid) {
        return {
          package: null,
          validation: {
            valid: false,
            errors: quizValidation.errors.map((e) => ({
              code: 'QUIZ_SCHEMA_ERROR',
              message: e.message,
              path: e.path,
            })),
            warnings,
          },
          filePath: path,
        };
      }

      const assets = new Map<string, Uint8Array>();
      for (const [assetPath, b64] of Object.entries(resp.assetsBase64 ?? {})) {
        assets.set(assetPath, base64ToUint8Array(b64));
      }

      const maxSizeByType: Record<string, number> = {
        image: MAX_IMAGE_SIZE_BYTES,
        audio: MAX_AUDIO_SIZE_BYTES,
        video: MAX_VIDEO_SIZE_BYTES,
      };

      for (const asset of resp.quiz.mediaAssets) {
        const assetCheck = validateMediaAsset(asset);
        if (!assetCheck.valid) {
          return {
            package: null,
            validation: {
              valid: false,
              errors: assetCheck.errors.map((e) => ({
                code: 'INVALID_MEDIA_ASSET',
                message: e.message,
                path: asset.path,
              })),
              warnings,
            },
            filePath: path,
          };
        }

        const normalizedPath = asset.path.startsWith(`${QUIZX_ASSETS_DIR}/`)
          ? asset.path
          : `${QUIZX_ASSETS_DIR}/${asset.path}`;
        const bytes = assets.get(asset.path) ?? assets.get(normalizedPath);
        if (!bytes) {
          warnings.push({
            code: 'MISSING_ASSET',
            message: `Referenced asset not found in package: ${asset.path}`,
          });
          continue;
        }

        if (bytes.byteLength !== asset.sizeBytes) {
          return {
            package: null,
            validation: {
              valid: false,
              errors: [
                {
                  code: 'ASSET_SIZE_MISMATCH',
                  message: `Asset byte length (${bytes.byteLength}) does not match declared sizeBytes (${asset.sizeBytes}): ${asset.path}`,
                  path: asset.path,
                },
              ],
              warnings,
            },
            filePath: path,
          };
        }

        const maxBytes = maxSizeByType[asset.type] ?? 0;
        if (bytes.byteLength > maxBytes) {
          return {
            package: null,
            validation: {
              valid: false,
              errors: [
                {
                  code: 'ASSET_SIZE_EXCEEDED',
                  message: `Extracted asset exceeds maximum size for ${asset.type}: ${asset.path}`,
                  path: asset.path,
                },
              ],
              warnings,
            },
            filePath: path,
          };
        }
      }

      const pkg: QuizxPackage = {
        manifest: resp.manifest,
        quiz: resp.quiz,
        assets,
      };
      recordRecentQuiz(pkg.quiz, path);
      return {
        package: pkg,
        validation: { valid: true, errors: [], warnings },
        filePath: path,
      };
    } catch (err) {
      return {
        package: null,
        validation: {
          valid: false,
          errors: [
            { code: 'OPEN_FAILED', message: err instanceof Error ? err.message : String(err) },
          ],
          warnings: [],
        },
        filePath: path,
      };
    }
  }

  return {
    package: null,
    validation: {
      valid: false,
      errors: [{ code: 'NO_TAURI', message: 'File path opening requires desktop runtime.' }],
      warnings: [],
    },
  };
}

export async function openQuizxFromBuffer(
  buffer: ArrayBuffer,
  fileName?: string
): Promise<OpenQuizxResult> {
  const result = await readQuizxPackage(buffer);
  if (result.validation.valid && result.package) {
    recordRecentQuiz(result.package.quiz, fileName);
  }
  return {
    package: result.package,
    validation: result.validation,
    filePath: fileName,
  };
}

export async function pickQuizxFileDialog(): Promise<OpenQuizxResult | null> {
  if (isTauriEnvironment()) {
    const selected = await openDialog({
      multiple: false,
      filters: [{ name: 'Quizora Package', extensions: ['quizx'] }],
    });
    if (!selected || typeof selected !== 'string') return null;
    return openQuizxByPath(selected);
  }

  // Fallback browser file picker
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.quizx';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const buf = await file.arrayBuffer();
      resolve(await openQuizxFromBuffer(buf, file.name));
    };
    input.click();
  });
}

export async function checkStartupQuizxFile(): Promise<string | null> {
  if (!isTauriEnvironment()) return null;
  try {
    return await invoke<string | null>('get_startup_file');
  } catch {
    return null;
  }
}

// ─── Session Persistence (SQLite in Tauri, localStorage fallback in browser) ─

export async function saveSessionResults(
  packageId: string,
  gameMode: string,
  startedAt: string,
  results: SessionResults
): Promise<void> {
  const topScore = results.participantResults[0]?.totalScore ?? 0;

  if (isTauriEnvironment()) {
    await invoke('save_game_session', {
      payload: {
        id: results.sessionId,
        packageId,
        quizTitle: results.quizTitle,
        gameMode,
        startedAt,
        completedAt: results.completedAt,
        totalScore: topScore,
        status: 'completed',
        participants: results.participantResults.map((pr) => ({
          id: pr.participant.id,
          name: pr.participant.name,
          participantType: pr.participant.type,
          color: pr.participant.color ?? null,
          totalScore: pr.totalScore,
        })),
        questionResults: results.participantResults.flatMap((pr) =>
          pr.answers.map((a) => ({
            participantId: pr.participant.id,
            questionId: a.questionId,
            selectedAnswers: JSON.stringify(a.selectedAnswers),
            isCorrect: a.isCorrect,
            pointsEarned: a.pointsEarned,
            responseTimeMs: a.responseTimeMs,
          }))
        ),
      },
    });
    return;
  }

  // Browser / Vitest local fallback
  const summary: StoredSessionSummary = {
    id: results.sessionId,
    packageId,
    quizTitle: results.quizTitle,
    gameMode,
    startedAt,
    completedAt: results.completedAt,
    totalScore: topScore,
    participantCount: results.participantResults.length,
    status: 'completed',
  };

  const existing = await listStoredSessions();
  const next: StoredSessionRecord[] = [
    { summary, results },
    ...existing.filter((s) => s.summary.id !== summary.id),
  ];
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
}

export async function listStoredSessions(): Promise<StoredSessionRecord[]> {
  if (isTauriEnvironment()) {
    try {
      const summaries = await invoke<StoredSessionSummary[]>('list_session_history', { limit: 50 });
      const detailed: StoredSessionRecord[] = [];
      for (const summary of summaries) {
        const results = await invoke<SessionResults | null>('get_session_detail', {
          sessionId: summary.id,
        });
        if (results) {
          detailed.push({ summary, results });
        }
      }
      return detailed;
    } catch {
      return [];
    }
  }

  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    return raw ? (JSON.parse(raw) as StoredSessionRecord[]) : [];
  } catch {
    return [];
  }
}

export async function deleteStoredSession(sessionId: string): Promise<void> {
  if (isTauriEnvironment()) {
    await invoke('delete_session', { sessionId });
    return;
  }
  const existing = await listStoredSessions();
  const filtered = existing.filter((s) => s.summary.id !== sessionId);
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(filtered));
}

export async function exportCsvReport(filename: string, csvContent: string): Promise<void> {
  if (isTauriEnvironment()) {
    await invoke('export_csv_file', { defaultName: filename, content: csvContent });
    return;
  }

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

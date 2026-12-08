import { z } from 'zod';
import {
  QuizSchema,
  QuestionSchema,
  MultipleChoiceQuestionSchema,
  TrueFalseQuestionSchema,
  MultipleSelectQuestionSchema,
  ImageQuestionSchema,
  FillInTheBlankQuestionSchema,
  MatchingPairsQuestionSchema,
  MediaAssetSchema,
  QuizSettingsSchema,
} from './quiz.schema';
import type { Quiz, Question } from './quiz.schema';

// ─── Validation Result ─────────────────────────────────────────────────────────

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

export interface ValidationError {
  path: string;
  message: string;
}

function zodErrorToValidationErrors(error: z.ZodError): ValidationError[] {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

// ─── Quiz Validation ───────────────────────────────────────────────────────────

export function validateQuiz(data: unknown): ValidationResult {
  const result = QuizSchema.safeParse(data);
  if (result.success) {
    return { valid: true, errors: [] };
  }
  return { valid: false, errors: zodErrorToValidationErrors(result.error) };
}

export function parseQuiz(data: unknown): Quiz {
  return QuizSchema.parse(data);
}

// ─── Question Validation ───────────────────────────────────────────────────────

export function validateQuestion(data: unknown): ValidationResult {
  const result = QuestionSchema.safeParse(data);
  if (result.success) {
    return { valid: true, errors: [] };
  }
  return { valid: false, errors: zodErrorToValidationErrors(result.error) };
}

export function parseQuestion(data: unknown): Question {
  return QuestionSchema.parse(data);
}

// ─── Specific question type validators ────────────────────────────────────────

export const validateMultipleChoice = (d: unknown) =>
  MultipleChoiceQuestionSchema.safeParse(d);
export const validateTrueFalse = (d: unknown) => TrueFalseQuestionSchema.safeParse(d);
export const validateMultipleSelect = (d: unknown) => MultipleSelectQuestionSchema.safeParse(d);
export const validateImageQuestion = (d: unknown) => ImageQuestionSchema.safeParse(d);
export const validateFillInTheBlank = (d: unknown) => FillInTheBlankQuestionSchema.safeParse(d);
export const validateMatchingPairs = (d: unknown) => MatchingPairsQuestionSchema.safeParse(d);

// ─── Quiz Readiness Check ─────────────────────────────────────────────────────

/**
 * Business-rule-level readiness check beyond schema validation.
 * A quiz is "ready" when it has a title, at least one question,
 * and all questions are individually valid.
 */
export function checkQuizReadiness(quiz: Quiz): ValidationResult {
  const errors: ValidationError[] = [];

  if (!quiz.title.trim()) {
    errors.push({ path: 'title', message: 'Quiz must have a title' });
  }

  if (quiz.questions.length === 0) {
    errors.push({ path: 'questions', message: 'Quiz must have at least one question' });
  }

  const mediaIds = new Set(quiz.mediaAssets.map((m) => m.id));

  quiz.questions.forEach((question, idx) => {
    const result = validateQuestion(question);
    if (!result.valid) {
      result.errors.forEach((e) => {
        errors.push({ path: `questions[${idx}].${e.path}`, message: e.message });
      });
    }

    // Verify media references exist
    if (question.mediaId && !mediaIds.has(question.mediaId)) {
      errors.push({
        path: `questions[${idx}].mediaId`,
        message: `Referenced media asset ${question.mediaId} not found`,
      });
    }

    if ('options' in question) {
      question.options.forEach((opt, optIdx) => {
        if (opt.mediaId && !mediaIds.has(opt.mediaId)) {
          errors.push({
            path: `questions[${idx}].options[${optIdx}].mediaId`,
            message: `Referenced media asset ${opt.mediaId} not found`,
          });
        }
      });
    }
  });

  // Verify cover media exists if set
  if (quiz.coverMediaId && !mediaIds.has(quiz.coverMediaId)) {
    errors.push({ path: 'coverMediaId', message: 'Cover media asset not found' });
  }

  return { valid: errors.length === 0, errors };
}

// ─── Media Validation ──────────────────────────────────────────────────────────

export const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
export const SUPPORTED_AUDIO_TYPES = ['audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/aac'];
export const SUPPORTED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/ogg'];

export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AUDIO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_VIDEO_SIZE_BYTES = 200 * 1024 * 1024; // 200 MB

export function validateMediaAsset(data: unknown): ValidationResult {
  const result = MediaAssetSchema.safeParse(data);
  if (!result.success) {
    return { valid: false, errors: zodErrorToValidationErrors(result.error) };
  }

  const asset = result.data;
  const errors: ValidationError[] = [];

  const allowedTypes: Record<string, string[]> = {
    image: SUPPORTED_IMAGE_TYPES,
    audio: SUPPORTED_AUDIO_TYPES,
    video: SUPPORTED_VIDEO_TYPES,
  };

  const maxSizes: Record<string, number> = {
    image: MAX_IMAGE_SIZE_BYTES,
    audio: MAX_AUDIO_SIZE_BYTES,
    video: MAX_VIDEO_SIZE_BYTES,
  };

  if (!allowedTypes[asset.type]?.includes(asset.mimeType)) {
    errors.push({ path: 'mimeType', message: `Unsupported MIME type: ${asset.mimeType}` });
  }

  if (asset.sizeBytes > (maxSizes[asset.type] ?? 0)) {
    errors.push({ path: 'sizeBytes', message: `File exceeds maximum size for ${asset.type}` });
  }

  return { valid: errors.length === 0, errors };
}

// ─── Settings Validation ───────────────────────────────────────────────────────

export function validateQuizSettings(data: unknown): ValidationResult {
  const result = QuizSettingsSchema.safeParse(data);
  if (result.success) return { valid: true, errors: [] };
  return { valid: false, errors: zodErrorToValidationErrors(result.error) };
}

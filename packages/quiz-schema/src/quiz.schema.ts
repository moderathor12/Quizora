import { z } from 'zod';

// ─── IDs ───────────────────────────────────────────────────────────────────────

export const QuizIdSchema = z.string().uuid();
export const QuestionIdSchema = z.string().uuid();
export const AnswerIdSchema = z.string().uuid();
export const MediaIdSchema = z.string().uuid();

// ─── Media ────────────────────────────────────────────────────────────────────

export const MediaTypeSchema = z.enum(['image', 'audio', 'video']);

export const MediaAssetSchema = z.object({
  id: MediaIdSchema,
  type: MediaTypeSchema,
  /** Relative path inside the .quizx archive assets/ directory */
  path: z.string().min(1),
  mimeType: z.string().min(1),
  /** File size in bytes */
  sizeBytes: z.number().int().nonnegative(),
  originalFilename: z.string().optional(),
});

export type MediaType = z.infer<typeof MediaTypeSchema>;
export type MediaAsset = z.infer<typeof MediaAssetSchema>;

// ─── Answer Option ────────────────────────────────────────────────────────────

export const AnswerOptionSchema = z.object({
  id: AnswerIdSchema,
  text: z.string().min(1, 'Answer text is required'),
  mediaId: MediaIdSchema.optional(),
});

export type AnswerOption = z.infer<typeof AnswerOptionSchema>;

// ─── Question Types ───────────────────────────────────────────────────────────

export const QuestionTypeSchema = z.enum([
  'multiple_choice',
  'true_false',
  'multiple_select',
  'image_question',
  'fill_in_the_blank',
  'matching_pairs',
]);

export type QuestionType = z.infer<typeof QuestionTypeSchema>;

// Base fields shared by all question types
const QuestionBaseSchema = z.object({
  id: QuestionIdSchema,
  type: QuestionTypeSchema,
  text: z.string().min(1, 'Question text is required'),
  mediaId: MediaIdSchema.optional(),
  /** Points awarded for a fully correct answer */
  points: z.number().int().nonnegative().default(1000),
  /** Timer in seconds. 0 means no timer. */
  timeLimitSeconds: z.number().int().nonnegative().default(30),
  explanation: z.string().optional(),
  /** Display order within quiz */
  order: z.number().int().nonnegative(),
});

// A. Multiple Choice
export const MultipleChoiceQuestionSchema = QuestionBaseSchema.extend({
  type: z.literal('multiple_choice'),
  options: z
    .array(AnswerOptionSchema)
    .min(2, 'At least 2 options required')
    .max(6, 'Maximum 6 options'),
  correctAnswerId: AnswerIdSchema,
});

// B. True / False
export const TrueFalseQuestionSchema = QuestionBaseSchema.extend({
  type: z.literal('true_false'),
  correctAnswer: z.enum(['true', 'false']),
});

// C. Multiple Select
export const MultipleSelectQuestionSchema = QuestionBaseSchema.extend({
  type: z.literal('multiple_select'),
  options: z
    .array(AnswerOptionSchema)
    .min(2, 'At least 2 options required')
    .max(8, 'Maximum 8 options'),
  correctAnswerIds: z.array(AnswerIdSchema).min(1, 'At least one correct answer required'),
  /** If true, partial credit is awarded proportionally */
  allowPartialCredit: z.boolean().default(false),
});

// D. Image Question (image is on the question, MC-style answers)
export const ImageQuestionSchema = QuestionBaseSchema.extend({
  type: z.literal('image_question'),
  /** Media ID is required for image questions */
  mediaId: MediaIdSchema,
  options: z
    .array(AnswerOptionSchema)
    .min(2, 'At least 2 options required')
    .max(6, 'Maximum 6 options'),
  correctAnswerId: AnswerIdSchema,
});

// E. Fill in the Blank
export const FillInTheBlankQuestionSchema = QuestionBaseSchema.extend({
  type: z.literal('fill_in_the_blank'),
  /** The question text uses ___ or {{blank}} to denote the blank position */
  acceptedAnswers: z
    .array(z.string().min(1))
    .min(1, 'At least one accepted answer is required'),
  caseSensitive: z.boolean().default(false),
  normalizeWhitespace: z.boolean().default(true),
});

// F. Matching Pairs
export const MatchingPairSchema = z.object({
  id: z.string().uuid(),
  left: z.string().min(1),
  right: z.string().min(1),
});

export const MatchingPairsQuestionSchema = QuestionBaseSchema.extend({
  type: z.literal('matching_pairs'),
  pairs: z.array(MatchingPairSchema).min(2, 'At least 2 pairs required').max(8),
});

export type MultipleChoiceQuestion = z.infer<typeof MultipleChoiceQuestionSchema>;
export type TrueFalseQuestion = z.infer<typeof TrueFalseQuestionSchema>;
export type MultipleSelectQuestion = z.infer<typeof MultipleSelectQuestionSchema>;
export type ImageQuestion = z.infer<typeof ImageQuestionSchema>;
export type FillInTheBlankQuestion = z.infer<typeof FillInTheBlankQuestionSchema>;
export type MatchingPairsQuestion = z.infer<typeof MatchingPairsQuestionSchema>;
export type MatchingPair = z.infer<typeof MatchingPairSchema>;

// Discriminated union of all question types
const BaseQuestionUnionSchema = z.discriminatedUnion('type', [
  MultipleChoiceQuestionSchema,
  TrueFalseQuestionSchema,
  MultipleSelectQuestionSchema,
  ImageQuestionSchema,
  FillInTheBlankQuestionSchema,
  MatchingPairsQuestionSchema,
]);

function checkUniqueIds(
  items: ReadonlyArray<{ id: string }>,
  basePath: (string | number)[],
  label: string,
  ctx: z.RefinementCtx
): Set<string> {
  const seen = new Set<string>();
  items.forEach((item, idx) => {
    if (seen.has(item.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...basePath, idx, 'id'],
        message: `Duplicate ${label} id: ${item.id}`,
      });
    }
    seen.add(item.id);
  });
  return seen;
}

export const QuestionSchema = BaseQuestionUnionSchema.superRefine((q, ctx) => {
  if (q.type === 'multiple_choice' || q.type === 'image_question') {
    const optionIds = checkUniqueIds(q.options, ['options'], 'option', ctx);
    if (!optionIds.has(q.correctAnswerId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctAnswerId'],
        message: `correctAnswerId ${q.correctAnswerId} must match an option id`,
      });
    }
  } else if (q.type === 'multiple_select') {
    const optionIds = checkUniqueIds(q.options, ['options'], 'option', ctx);
    q.correctAnswerIds.forEach((id, idx) => {
      if (!optionIds.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['correctAnswerIds', idx],
          message: `correctAnswerIds[${idx}] (${id}) must match an option id`,
        });
      }
    });
  } else if (q.type === 'matching_pairs') {
    checkUniqueIds(q.pairs, ['pairs'], 'pair', ctx);
  }
});

export type Question = z.infer<typeof QuestionSchema>;

// ─── Theme ────────────────────────────────────────────────────────────────────

export const QuizThemeIdSchema = z.enum([
  'classic_blue',
  'midnight',
  'minimal_light',
  'neon',
  'classroom',
]);

export type QuizThemeId = z.infer<typeof QuizThemeIdSchema>;

export const QuizThemeSchema = z.object({
  id: QuizThemeIdSchema,
  /** Tokens can override defaults */
  primaryColor: z.string().optional(),
  backgroundColor: z.string().optional(),
  surfaceColor: z.string().optional(),
  textColor: z.string().optional(),
  accentColor: z.string().optional(),
});

export type QuizTheme = z.infer<typeof QuizThemeSchema>;

// ─── Game Mode ────────────────────────────────────────────────────────────────

export const GameModeSchema = z.enum(['individual', 'team', 'self_paced']);
export type GameMode = z.infer<typeof GameModeSchema>;

// ─── Quiz Settings ────────────────────────────────────────────────────────────

export const QuizSettingsSchema = z.object({
  /** Shuffle question order on each play */
  shuffleQuestions: z.boolean().default(false),
  /** Shuffle answer options on each play */
  shuffleAnswers: z.boolean().default(true),
  /** Default timer for all questions in seconds (0 = no timer) */
  defaultTimeLimitSeconds: z.number().int().nonnegative().default(30),
  /** Default points for all questions */
  defaultPoints: z.number().int().nonnegative().default(1000),
  /** Enable time-based bonus scoring */
  timeBonusScoring: z.boolean().default(true),
  /** Available game modes */
  availableGameModes: z.array(GameModeSchema).min(1).default(['individual', 'team', 'self_paced']),
  /** Show correct answer after each question */
  showCorrectAnswer: z.boolean().default(true),
  /** Show explanation after each question */
  showExplanation: z.boolean().default(true),
  /** Enable sound effects */
  soundEnabled: z.boolean().default(true),
  theme: QuizThemeSchema.optional(),
  language: z.string().default('en'),
});

export type QuizSettings = z.infer<typeof QuizSettingsSchema>;

// ─── Quiz ─────────────────────────────────────────────────────────────────────

export const QuizStatusSchema = z.enum(['draft', 'ready', 'archived']);
export type QuizStatus = z.infer<typeof QuizStatusSchema>;

export const QuizSchema = z
  .object({
    id: QuizIdSchema,
    title: z.string().min(1, 'Quiz title is required').max(200),
    description: z.string().max(2000).optional(),
    author: z.string().max(100).optional(),
    coverMediaId: MediaIdSchema.optional(),
    status: QuizStatusSchema.default('draft'),
    language: z.string().default('en'),
    settings: QuizSettingsSchema,
    questions: z.array(QuestionSchema),
    /** All media assets referenced by this quiz */
    mediaAssets: z.array(MediaAssetSchema),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    /** Schema version for migration purposes */
    schemaVersion: z.string().default('1.0.0'),
  })
  .superRefine((quiz, ctx) => {
    checkUniqueIds(quiz.questions, ['questions'], 'question', ctx);
    checkUniqueIds(quiz.mediaAssets, ['mediaAssets'], 'mediaAsset', ctx);
  });

export type Quiz = z.infer<typeof QuizSchema>;

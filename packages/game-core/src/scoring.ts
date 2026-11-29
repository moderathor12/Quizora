import type {
  Question,
  MultipleChoiceQuestion,
  TrueFalseQuestion,
  MultipleSelectQuestion,
  ImageQuestion,
  FillInTheBlankQuestion,
  MatchingPairsQuestion,
} from '@quizora/quiz-schema';

// ─── Scoring Configuration ─────────────────────────────────────────────────────

export const DEFAULT_BASE_POINTS = 1000;
export const TIME_BONUS_MULTIPLIER = 0.5; // Up to 50% bonus for speed

export interface ScoringContext {
  timeLimitMs: number;
  responseTimeMs: number;
  timeBonusScoringEnabled: boolean;
}

/**
 * Calculate points earned for a correct answer.
 * With time bonus: faster answers get up to 50% more points.
 * Without time bonus: always returns basePoints.
 */
export function calculatePoints(basePoints: number, context: ScoringContext): number {
  if (!context.timeBonusScoringEnabled || context.timeLimitMs <= 0) {
    return basePoints;
  }

  const timeRatio = Math.max(
    0,
    1 - context.responseTimeMs / context.timeLimitMs
  );
  const bonus = Math.round(basePoints * TIME_BONUS_MULTIPLIER * timeRatio);
  return basePoints + bonus;
}

// ─── Answer Validation ─────────────────────────────────────────────────────────

export interface AnswerValidationResult {
  isCorrect: boolean;
  /** Points earned (0 for incorrect unless partial credit) */
  pointsEarned: number;
  /** For partial credit: fraction of full credit earned (0–1) */
  creditFraction: number;
}

export function validateMultipleChoiceAnswer(
  question: MultipleChoiceQuestion | ImageQuestion,
  selectedAnswerId: string,
  scoringContext: ScoringContext
): AnswerValidationResult {
  const isCorrect = selectedAnswerId === question.correctAnswerId;
  const pointsEarned = isCorrect
    ? calculatePoints(question.points, scoringContext)
    : 0;
  return { isCorrect, pointsEarned, creditFraction: isCorrect ? 1 : 0 };
}

export function validateTrueFalseAnswer(
  question: TrueFalseQuestion,
  selectedAnswer: 'true' | 'false',
  scoringContext: ScoringContext
): AnswerValidationResult {
  const isCorrect = selectedAnswer === question.correctAnswer;
  const pointsEarned = isCorrect
    ? calculatePoints(question.points, scoringContext)
    : 0;
  return { isCorrect, pointsEarned, creditFraction: isCorrect ? 1 : 0 };
}

export function validateMultipleSelectAnswer(
  question: MultipleSelectQuestion,
  selectedAnswerIds: string[],
  scoringContext: ScoringContext
): AnswerValidationResult {
  const correctSet = new Set(question.correctAnswerIds);
  const selectedSet = new Set(selectedAnswerIds);

  const correctlySelected = [...selectedSet].filter((id) => correctSet.has(id)).length;
  const incorrectlySelected = [...selectedSet].filter((id) => !correctSet.has(id)).length;
  const totalCorrect = correctSet.size;

  if (question.allowPartialCredit) {
    // Award proportional credit minus penalty for wrong selections
    const rawFraction = Math.max(
      0,
      (correctlySelected - incorrectlySelected) / totalCorrect
    );
    const creditFraction = Math.min(1, rawFraction);
    const pointsEarned = Math.round(calculatePoints(question.points, scoringContext) * creditFraction);
    return {
      isCorrect: creditFraction === 1,
      pointsEarned,
      creditFraction,
    };
  } else {
    // All-or-nothing
    const isCorrect =
      correctlySelected === totalCorrect && incorrectlySelected === 0;
    const pointsEarned = isCorrect ? calculatePoints(question.points, scoringContext) : 0;
    return { isCorrect, pointsEarned, creditFraction: isCorrect ? 1 : 0 };
  }
}

export function validateFillInTheBlankAnswer(
  question: FillInTheBlankQuestion,
  submittedText: string,
  scoringContext: ScoringContext
): AnswerValidationResult {
  let normalized = submittedText;
  if (question.normalizeWhitespace) {
    normalized = normalized.trim().replace(/\s+/g, ' ');
  }

  const accepted = question.acceptedAnswers.map((a) =>
    question.normalizeWhitespace ? a.trim().replace(/\s+/g, ' ') : a
  );

  const isCorrect = question.caseSensitive
    ? accepted.includes(normalized)
    : accepted.some((a) => a.toLowerCase() === normalized.toLowerCase());

  const pointsEarned = isCorrect ? calculatePoints(question.points, scoringContext) : 0;
  return { isCorrect, pointsEarned, creditFraction: isCorrect ? 1 : 0 };
}

export function validateMatchingPairsAnswer(
  question: MatchingPairsQuestion,
  /** Map from pair ID to the selected right-side value */
  submittedPairs: Record<string, string>,
  scoringContext: ScoringContext
): AnswerValidationResult {
  const totalPairs = question.pairs.length;
  let correctPairs = 0;

  for (const pair of question.pairs) {
    if (submittedPairs[pair.id] === pair.right) {
      correctPairs++;
    }
  }

  const creditFraction = correctPairs / totalPairs;
  const isCorrect = creditFraction === 1;
  const basePoints = calculatePoints(question.points, scoringContext);
  const pointsEarned = Math.round(basePoints * creditFraction);

  return { isCorrect, pointsEarned, creditFraction };
}

/**
 * Unified answer validator — dispatches to the appropriate function.
 */
export function validateAnswer(
  question: Question,
  submission: {
    selectedIds?: string[];
    selectedText?: string;
    pairMap?: Record<string, string>;
  },
  scoringContext: ScoringContext
): AnswerValidationResult {
  switch (question.type) {
    case 'multiple_choice':
      return validateMultipleChoiceAnswer(
        question,
        submission.selectedIds?.[0] ?? '',
        scoringContext
      );
    case 'image_question':
      return validateMultipleChoiceAnswer(
        question,
        submission.selectedIds?.[0] ?? '',
        scoringContext
      );
    case 'true_false':
      return validateTrueFalseAnswer(
        question,
        (submission.selectedIds?.[0] ?? 'false') as 'true' | 'false',
        scoringContext
      );
    case 'multiple_select':
      return validateMultipleSelectAnswer(question, submission.selectedIds ?? [], scoringContext);
    case 'fill_in_the_blank':
      return validateFillInTheBlankAnswer(question, submission.selectedText ?? '', scoringContext);
    case 'matching_pairs':
      return validateMatchingPairsAnswer(question, submission.pairMap ?? {}, scoringContext);
  }
}

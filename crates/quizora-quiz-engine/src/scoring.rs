use crate::AnswerSubmission;
use quizora_schema::{
    FillInTheBlankQuestion, ImageQuestion, MatchingPairsQuestion, MultipleChoiceQuestion,
    MultipleSelectQuestion, OrderingQuestion, Question, ShortAnswerQuestion, TrueFalseQuestion,
};
use serde::{Deserialize, Serialize};

pub const DEFAULT_BASE_POINTS: u32 = 1000;
pub const TIME_BONUS_MULTIPLIER: f64 = 0.5;

/// Context for deterministic and time-bonus score calculation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScoringContext {
    pub time_limit_ms: u64,
    pub response_time_ms: u64,
    pub time_bonus_enabled: bool,
}

/// Outcome of evaluating a submitted answer.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EvaluationResult {
    pub is_correct: bool,
    pub points_earned: u32,
    pub credit_fraction: f64,
}

/// Calculates points earned for a correct answer.
/// With `time_bonus_enabled`, faster responses earn up to +50% bonus.
pub fn calculate_points(base_points: u32, ctx: &ScoringContext) -> u32 {
    if !ctx.time_bonus_enabled || ctx.time_limit_ms == 0 {
        return base_points;
    }
    let ratio = (1.0 - (ctx.response_time_ms as f64 / ctx.time_limit_ms as f64)).clamp(0.0, 1.0);
    let bonus = (f64::from(base_points) * TIME_BONUS_MULTIPLIER * ratio).round() as u32;
    base_points.saturating_add(bonus)
}

fn normalize_text(input: &str, normalize_ws: bool) -> String {
    if !normalize_ws {
        return input.to_string();
    }
    input.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn evaluate_single_choice(
    correct_id: uuid::Uuid,
    base_points: u32,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    let is_correct = submission.selected_ids.first().copied() == Some(correct_id);
    let points_earned = if is_correct {
        calculate_points(base_points, ctx)
    } else {
        0
    };
    EvaluationResult {
        is_correct,
        points_earned,
        credit_fraction: if is_correct { 1.0 } else { 0.0 },
    }
}

fn evaluate_multiple_choice(
    q: &MultipleChoiceQuestion,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    evaluate_single_choice(q.correct_answer_id, q.meta.points, submission, ctx)
}

fn evaluate_image_question(
    q: &ImageQuestion,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    evaluate_single_choice(q.correct_answer_id, q.meta.points, submission, ctx)
}

fn evaluate_true_false(
    q: &TrueFalseQuestion,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    let is_correct = submission.true_false == Some(q.correct_answer);
    let points_earned = if is_correct {
        calculate_points(q.meta.points, ctx)
    } else {
        0
    };
    EvaluationResult {
        is_correct,
        points_earned,
        credit_fraction: if is_correct { 1.0 } else { 0.0 },
    }
}

fn evaluate_multiple_select(
    q: &MultipleSelectQuestion,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    use std::collections::HashSet;
    let correct_set: HashSet<_> = q.correct_answer_ids.iter().copied().collect();
    let selected_set: HashSet<_> = submission.selected_ids.iter().copied().collect();

    if correct_set.is_empty() {
        return EvaluationResult {
            is_correct: false,
            points_earned: 0,
            credit_fraction: 0.0,
        };
    }

    let correctly_selected = selected_set.intersection(&correct_set).count() as isize;
    let incorrectly_selected = selected_set.difference(&correct_set).count() as isize;
    let total_correct = correct_set.len() as f64;

    if q.allow_partial_credit {
        let raw =
            ((correctly_selected - incorrectly_selected) as f64 / total_correct).clamp(0.0, 1.0);
        let full = calculate_points(q.meta.points, ctx);
        let points_earned = (f64::from(full) * raw).round() as u32;
        EvaluationResult {
            is_correct: (raw - 1.0).abs() < f64::EPSILON,
            points_earned,
            credit_fraction: raw,
        }
    } else {
        let is_correct =
            correctly_selected as usize == correct_set.len() && incorrectly_selected == 0;
        let points_earned = if is_correct {
            calculate_points(q.meta.points, ctx)
        } else {
            0
        };
        EvaluationResult {
            is_correct,
            points_earned,
            credit_fraction: if is_correct { 1.0 } else { 0.0 },
        }
    }
}

fn evaluate_text_match(
    accepted_answers: &[String],
    case_sensitive: bool,
    normalize_ws: bool,
    base_points: u32,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    let submitted = normalize_text(submission.text.as_deref().unwrap_or(""), normalize_ws);
    let is_correct = !submitted.is_empty()
        && accepted_answers.iter().any(|ans| {
            let candidate = normalize_text(ans, normalize_ws);
            if case_sensitive {
                candidate == submitted
            } else {
                candidate.eq_ignore_ascii_case(&submitted)
            }
        });
    let points_earned = if is_correct {
        calculate_points(base_points, ctx)
    } else {
        0
    };
    EvaluationResult {
        is_correct,
        points_earned,
        credit_fraction: if is_correct { 1.0 } else { 0.0 },
    }
}

fn evaluate_short_answer(
    q: &ShortAnswerQuestion,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    evaluate_text_match(
        &q.accepted_answers,
        q.case_sensitive,
        q.normalize_whitespace,
        q.meta.points,
        submission,
        ctx,
    )
}

fn evaluate_fill_in_the_blank(
    q: &FillInTheBlankQuestion,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    evaluate_text_match(
        &q.accepted_answers,
        q.case_sensitive,
        q.normalize_whitespace,
        q.meta.points,
        submission,
        ctx,
    )
}

fn evaluate_matching_pairs(
    q: &MatchingPairsQuestion,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    if q.pairs.is_empty() {
        return EvaluationResult {
            is_correct: false,
            points_earned: 0,
            credit_fraction: 0.0,
        };
    }
    let correct_count = q
        .pairs
        .iter()
        .filter(|pair| submission.pairs.get(&pair.id) == Some(&pair.right))
        .count();
    let fraction = correct_count as f64 / q.pairs.len() as f64;
    let is_correct = correct_count == q.pairs.len();
    let points_earned = (f64::from(calculate_points(q.meta.points, ctx)) * fraction).round() as u32;
    EvaluationResult {
        is_correct,
        points_earned,
        credit_fraction: fraction,
    }
}

fn evaluate_ordering(
    q: &OrderingQuestion,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    if q.items.is_empty() {
        return EvaluationResult {
            is_correct: false,
            points_earned: 0,
            credit_fraction: 0.0,
        };
    }
    let mut expected = q.items.clone();
    expected.sort_by_key(|item| item.correct_position);

    let matches = expected
        .iter()
        .enumerate()
        .filter(|(idx, item)| submission.ordering.get(*idx) == Some(&item.id))
        .count();

    let fraction = if q.allow_partial_credit {
        matches as f64 / expected.len() as f64
    } else if matches == expected.len() && submission.ordering.len() == expected.len() {
        1.0
    } else {
        0.0
    };
    let is_correct = matches == expected.len() && submission.ordering.len() == expected.len();
    let points_earned = (f64::from(calculate_points(q.meta.points, ctx)) * fraction).round() as u32;
    EvaluationResult {
        is_correct,
        points_earned,
        credit_fraction: fraction,
    }
}

/// Evaluates an answer for any supported `Question` type.
pub fn evaluate_question(
    question: &Question,
    submission: &AnswerSubmission,
    ctx: &ScoringContext,
) -> EvaluationResult {
    match question {
        Question::MultipleChoice(q) => evaluate_multiple_choice(q, submission, ctx),
        Question::ImageQuestion(q) => evaluate_image_question(q, submission, ctx),
        Question::TrueFalse(q) => evaluate_true_false(q, submission, ctx),
        Question::MultipleSelect(q) => evaluate_multiple_select(q, submission, ctx),
        Question::ShortAnswer(q) => evaluate_short_answer(q, submission, ctx),
        Question::FillInTheBlank(q) => evaluate_fill_in_the_blank(q, submission, ctx),
        Question::MatchingPairs(q) => evaluate_matching_pairs(q, submission, ctx),
        Question::Ordering(q) => evaluate_ordering(q, submission, ctx),
        Question::Poll(q) => {
            let participated = !submission.selected_ids.is_empty();
            EvaluationResult {
                is_correct: participated,
                points_earned: if participated { q.meta.points } else { 0 },
                credit_fraction: if participated { 1.0 } else { 0.0 },
            }
        }
        Question::OpenEnded(q) => {
            let non_empty = submission
                .text
                .as_deref()
                .map(|t| !t.trim().is_empty())
                .unwrap_or(false);
            EvaluationResult {
                is_correct: non_empty,
                points_earned: if non_empty { q.meta.points } else { 0 },
                credit_fraction: if non_empty { 1.0 } else { 0.0 },
            }
        }
    }
}

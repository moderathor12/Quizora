use crate::{AnswerOption, Question, Quiz};
use std::collections::HashSet;
use uuid::Uuid;

/// Validation error emitted when a quiz or question violates schema invariants.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidationIssue {
    pub path: String,
    pub message: String,
}

impl ValidationIssue {
    pub fn new(path: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            path: path.into(),
            message: message.into(),
        }
    }
}

fn validate_unique_options(
    options: &[AnswerOption],
    min: usize,
    max: usize,
    base_path: &str,
    issues: &mut Vec<ValidationIssue>,
) -> HashSet<Uuid> {
    if options.len() < min {
        issues.push(ValidationIssue::new(
            format!("{base_path}.options"),
            format!("At least {min} options are required"),
        ));
    }
    if options.len() > max {
        issues.push(ValidationIssue::new(
            format!("{base_path}.options"),
            format!("At most {max} options are allowed"),
        ));
    }

    let mut ids = HashSet::new();
    for (idx, opt) in options.iter().enumerate() {
        if opt.text.trim().is_empty() {
            issues.push(ValidationIssue::new(
                format!("{base_path}.options[{idx}].text"),
                "Answer option text cannot be empty",
            ));
        }
        if !ids.insert(opt.id) {
            issues.push(ValidationIssue::new(
                format!("{base_path}.options[{idx}].id"),
                format!("Duplicate option id: {}", opt.id),
            ));
        }
    }
    ids
}

/// Validates a single question and returns any structural or referential issues.
pub fn validate_question(question: &Question, index: usize) -> Vec<ValidationIssue> {
    let mut issues = Vec::new();
    let base = format!("questions[{index}]");

    if question.meta().text.trim().is_empty() {
        issues.push(ValidationIssue::new(
            format!("{base}.text"),
            "Question text cannot be empty",
        ));
    }

    match question {
        Question::MultipleChoice(q) => {
            let ids = validate_unique_options(&q.options, 2, 6, &base, &mut issues);
            if !ids.contains(&q.correct_answer_id) {
                issues.push(ValidationIssue::new(
                    format!("{base}.correctAnswerId"),
                    "correctAnswerId must match an existing option id",
                ));
            }
        }
        Question::ImageQuestion(q) => {
            if q.meta.media_id.is_none() {
                issues.push(ValidationIssue::new(
                    format!("{base}.mediaId"),
                    "Image question requires a mediaId",
                ));
            }
            let ids = validate_unique_options(&q.options, 2, 6, &base, &mut issues);
            if !ids.contains(&q.correct_answer_id) {
                issues.push(ValidationIssue::new(
                    format!("{base}.correctAnswerId"),
                    "correctAnswerId must match an existing option id",
                ));
            }
        }
        Question::TrueFalse(_) => {}
        Question::MultipleSelect(q) => {
            let ids = validate_unique_options(&q.options, 2, 8, &base, &mut issues);
            if q.correct_answer_ids.is_empty() {
                issues.push(ValidationIssue::new(
                    format!("{base}.correctAnswerIds"),
                    "At least one correct answer must be selected",
                ));
            }
            for (c_idx, cid) in q.correct_answer_ids.iter().enumerate() {
                if !ids.contains(cid) {
                    issues.push(ValidationIssue::new(
                        format!("{base}.correctAnswerIds[{c_idx}]"),
                        format!("Correct answer id {cid} does not match an option id"),
                    ));
                }
            }
        }
        Question::ShortAnswer(q) => {
            if q.accepted_answers.is_empty()
                || q.accepted_answers.iter().all(|a| a.trim().is_empty())
            {
                issues.push(ValidationIssue::new(
                    format!("{base}.acceptedAnswers"),
                    "At least one non-empty accepted answer is required",
                ));
            }
        }
        Question::FillInTheBlank(q) => {
            if q.accepted_answers.is_empty()
                || q.accepted_answers.iter().all(|a| a.trim().is_empty())
            {
                issues.push(ValidationIssue::new(
                    format!("{base}.acceptedAnswers"),
                    "At least one non-empty accepted answer is required",
                ));
            }
        }
        Question::MatchingPairs(q) => {
            if q.pairs.len() < 2 || q.pairs.len() > 8 {
                issues.push(ValidationIssue::new(
                    format!("{base}.pairs"),
                    "Matching questions require between 2 and 8 pairs",
                ));
            }
            let mut pair_ids = HashSet::new();
            for (p_idx, pair) in q.pairs.iter().enumerate() {
                if pair.left.trim().is_empty() || pair.right.trim().is_empty() {
                    issues.push(ValidationIssue::new(
                        format!("{base}.pairs[{p_idx}]"),
                        "Matching pair sides cannot be empty",
                    ));
                }
                if !pair_ids.insert(pair.id) {
                    issues.push(ValidationIssue::new(
                        format!("{base}.pairs[{p_idx}].id"),
                        format!("Duplicate pair id: {}", pair.id),
                    ));
                }
            }
        }
        Question::Ordering(q) => {
            if q.items.len() < 2 || q.items.len() > 10 {
                issues.push(ValidationIssue::new(
                    format!("{base}.items"),
                    "Ordering questions require between 2 and 10 items",
                ));
            }
            let mut item_ids = HashSet::new();
            for (i_idx, item) in q.items.iter().enumerate() {
                if item.text.trim().is_empty() {
                    issues.push(ValidationIssue::new(
                        format!("{base}.items[{i_idx}].text"),
                        "Ordering item text cannot be empty",
                    ));
                }
                if !item_ids.insert(item.id) {
                    issues.push(ValidationIssue::new(
                        format!("{base}.items[{i_idx}].id"),
                        format!("Duplicate ordering item id: {}", item.id),
                    ));
                }
            }
        }
        Question::Poll(q) => {
            let _ = validate_unique_options(&q.options, 2, 8, &base, &mut issues);
        }
        Question::OpenEnded(_) => {}
    }

    issues
}

/// Validates an entire `Quiz` aggregate.
pub fn validate_quiz(quiz: &Quiz) -> Result<(), Vec<ValidationIssue>> {
    let mut issues = Vec::new();

    if quiz.title.trim().is_empty() {
        issues.push(ValidationIssue::new("title", "Quiz title cannot be empty"));
    } else if quiz.title.chars().count() > 200 {
        issues.push(ValidationIssue::new(
            "title",
            "Quiz title cannot exceed 200 characters",
        ));
    }

    if quiz.questions.is_empty() {
        issues.push(ValidationIssue::new(
            "questions",
            "Quiz must contain at least one question",
        ));
    }

    let mut q_ids = HashSet::new();
    for (idx, q) in quiz.questions.iter().enumerate() {
        if !q_ids.insert(q.id()) {
            issues.push(ValidationIssue::new(
                format!("questions[{idx}].id"),
                format!("Duplicate question id: {}", q.id()),
            ));
        }
        issues.extend(validate_question(q, idx));
    }

    let mut media_ids = HashSet::new();
    for (idx, asset) in quiz.media_assets.iter().enumerate() {
        if !media_ids.insert(asset.id) {
            issues.push(ValidationIssue::new(
                format!("mediaAssets[{idx}].id"),
                format!("Duplicate mediaAsset id: {}", asset.id),
            ));
        }
    }

    if issues.is_empty() {
        Ok(())
    } else {
        Err(issues)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::question::{MultipleChoiceQuestion, QuestionMeta};

    #[test]
    fn validates_valid_multiple_choice_quiz() {
        let mut quiz = Quiz::new_draft("Sample Quiz");
        let opt1 = AnswerOption {
            id: Uuid::new_v4(),
            text: "Paris".into(),
            media_id: None,
        };
        let opt2 = AnswerOption {
            id: Uuid::new_v4(),
            text: "London".into(),
            media_id: None,
        };
        quiz.questions
            .push(Question::MultipleChoice(MultipleChoiceQuestion {
                meta: QuestionMeta {
                    id: Uuid::new_v4(),
                    text: "Capital of France?".into(),
                    media_id: None,
                    points: 1000,
                    time_limit_seconds: 30,
                    explanation: None,
                    order: 0,
                    difficulty: Default::default(),
                    randomize_options: false,
                },
                correct_answer_id: opt1.id,
                options: vec![opt1, opt2],
            }));

        assert!(validate_quiz(&quiz).is_ok());
    }

    #[test]
    fn rejects_invalid_correct_answer_id() {
        let mut quiz = Quiz::new_draft("Broken Quiz");
        quiz.questions
            .push(Question::MultipleChoice(MultipleChoiceQuestion {
                meta: QuestionMeta {
                    id: Uuid::new_v4(),
                    text: "2 + 2?".into(),
                    media_id: None,
                    points: 1000,
                    time_limit_seconds: 30,
                    explanation: None,
                    order: 0,
                    difficulty: Default::default(),
                    randomize_options: false,
                },
                correct_answer_id: Uuid::new_v4(),
                options: vec![
                    AnswerOption {
                        id: Uuid::new_v4(),
                        text: "3".into(),
                        media_id: None,
                    },
                    AnswerOption {
                        id: Uuid::new_v4(),
                        text: "4".into(),
                        media_id: None,
                    },
                ],
            }));

        let errs = validate_quiz(&quiz).expect_err("should fail validation");
        assert!(errs.iter().any(|e| e.path.contains("correctAnswerId")));
    }
}

//! Deterministic quiz execution engine, timer, scoring, and answer evaluation.

pub mod scoring;
pub mod session;

pub use scoring::{
    calculate_points, evaluate_question, EvaluationResult, ScoringContext, DEFAULT_BASE_POINTS,
    TIME_BONUS_MULTIPLIER,
};
pub use session::{
    is_valid_transition, AnswerRecord, GameSession, Participant, ParticipantType,
    SessionResultsSummary, TimerState,
};

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum EngineError {
    #[error("Invalid game phase transition from {from:?} to {to:?}")]
    InvalidTransition { from: GamePhase, to: GamePhase },
    #[error("Question {0} not found in session")]
    QuestionNotFound(Uuid),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GamePhase {
    Idle,
    Ready,
    Question,
    Answering,
    AnswerReveal,
    Leaderboard,
    Results,
}

/// Answer submission payload from Viewer or Studio Preview.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AnswerSubmission {
    pub selected_ids: Vec<Uuid>,
    pub text: Option<String>,
    pub true_false: Option<quizora_schema::TrueFalseAnswer>,
    pub pairs: HashMap<Uuid, String>,
    pub ordering: Vec<Uuid>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use quizora_schema::question::{
        AnswerOption, Difficulty, FillInTheBlankQuestion, MatchingPair, MatchingPairsQuestion,
        MultipleChoiceQuestion, MultipleSelectQuestion, OpenEndedQuestion, OrderingItem,
        OrderingQuestion, PollQuestion, QuestionMeta, ShortAnswerQuestion, TrueFalseAnswer,
        TrueFalseQuestion,
    };
    use quizora_schema::{GameMode, Question, Quiz};

    fn meta(text: &str) -> QuestionMeta {
        QuestionMeta {
            id: Uuid::new_v4(),
            text: text.into(),
            media_id: None,
            points: 1000,
            time_limit_seconds: 30,
            explanation: None,
            order: 0,
            difficulty: Difficulty::Medium,
            randomize_options: false,
        }
    }

    #[test]
    fn calculates_time_bonus_deterministically() {
        let ctx = ScoringContext {
            time_limit_ms: 30_000,
            response_time_ms: 0,
            time_bonus_enabled: true,
        };
        assert_eq!(calculate_points(1000, &ctx), 1500);

        let half = ScoringContext {
            response_time_ms: 15_000,
            ..ctx
        };
        assert_eq!(calculate_points(1000, &half), 1250);

        let no_bonus = ScoringContext {
            time_bonus_enabled: false,
            ..ctx
        };
        assert_eq!(calculate_points(1000, &no_bonus), 1000);
    }

    #[test]
    fn evaluates_all_question_types() {
        let ctx = ScoringContext {
            time_limit_ms: 30_000,
            response_time_ms: 30_000,
            time_bonus_enabled: true,
        };

        // 1. MultipleChoice
        let a1 = Uuid::new_v4();
        let a2 = Uuid::new_v4();
        let mc = Question::MultipleChoice(MultipleChoiceQuestion {
            meta: meta("MC"),
            options: vec![
                AnswerOption {
                    id: a1,
                    text: "A".into(),
                    media_id: None,
                },
                AnswerOption {
                    id: a2,
                    text: "B".into(),
                    media_id: None,
                },
            ],
            correct_answer_id: a1,
        });
        assert!(
            evaluate_question(
                &mc,
                &AnswerSubmission {
                    selected_ids: vec![a1],
                    ..Default::default()
                },
                &ctx
            )
            .is_correct
        );

        // 2. TrueFalse
        let tf = Question::TrueFalse(TrueFalseQuestion {
            meta: meta("TF"),
            correct_answer: TrueFalseAnswer::True,
        });
        assert!(
            evaluate_question(
                &tf,
                &AnswerSubmission {
                    true_false: Some(TrueFalseAnswer::True),
                    ..Default::default()
                },
                &ctx
            )
            .is_correct
        );

        // 3. MultipleSelect partial credit
        let ms = Question::MultipleSelect(MultipleSelectQuestion {
            meta: meta("MS"),
            options: vec![
                AnswerOption {
                    id: a1,
                    text: "1".into(),
                    media_id: None,
                },
                AnswerOption {
                    id: a2,
                    text: "2".into(),
                    media_id: None,
                },
            ],
            correct_answer_ids: vec![a1, a2],
            allow_partial_credit: true,
        });
        let ms_res = evaluate_question(
            &ms,
            &AnswerSubmission {
                selected_ids: vec![a1],
                ..Default::default()
            },
            &ctx,
        );
        assert!(!ms_res.is_correct);
        assert_eq!(ms_res.points_earned, 500);

        // 4. ShortAnswer & 5. FillInTheBlank
        let sa = Question::ShortAnswer(ShortAnswerQuestion {
            meta: meta("SA"),
            accepted_answers: vec!["Baku".into()],
            case_sensitive: false,
            normalize_whitespace: true,
        });
        assert!(
            evaluate_question(
                &sa,
                &AnswerSubmission {
                    text: Some("  baku ".into()),
                    ..Default::default()
                },
                &ctx
            )
            .is_correct
        );

        let fb = Question::FillInTheBlank(FillInTheBlankQuestion {
            meta: meta("FB"),
            accepted_answers: vec!["Rust".into()],
            case_sensitive: true,
            normalize_whitespace: true,
        });
        assert!(
            !evaluate_question(
                &fb,
                &AnswerSubmission {
                    text: Some("rust".into()),
                    ..Default::default()
                },
                &ctx
            )
            .is_correct
        );

        // 6. MatchingPairs
        let p1 = Uuid::new_v4();
        let p2 = Uuid::new_v4();
        let mp = Question::MatchingPairs(MatchingPairsQuestion {
            meta: meta("MP"),
            pairs: vec![
                MatchingPair {
                    id: p1,
                    left: "AZ".into(),
                    right: "Baku".into(),
                },
                MatchingPair {
                    id: p2,
                    left: "FR".into(),
                    right: "Paris".into(),
                },
            ],
        });
        let mut pair_map = HashMap::new();
        pair_map.insert(p1, "Baku".into());
        let mp_res = evaluate_question(
            &mp,
            &AnswerSubmission {
                pairs: pair_map,
                ..Default::default()
            },
            &ctx,
        );
        assert_eq!(mp_res.points_earned, 500);

        // 7. Ordering
        let o1 = Uuid::new_v4();
        let o2 = Uuid::new_v4();
        let ord = Question::Ordering(OrderingQuestion {
            meta: meta("ORD"),
            items: vec![
                OrderingItem {
                    id: o2,
                    text: "Second".into(),
                    correct_position: 1,
                },
                OrderingItem {
                    id: o1,
                    text: "First".into(),
                    correct_position: 0,
                },
            ],
            allow_partial_credit: false,
        });
        assert!(
            evaluate_question(
                &ord,
                &AnswerSubmission {
                    ordering: vec![o1, o2],
                    ..Default::default()
                },
                &ctx
            )
            .is_correct
        );

        // 8. Poll & 9. OpenEnded
        let poll = Question::Poll(PollQuestion {
            meta: meta("Poll"),
            options: vec![AnswerOption {
                id: a1,
                text: "Yes".into(),
                media_id: None,
            }],
            allow_multiple_selections: false,
        });
        assert!(
            evaluate_question(
                &poll,
                &AnswerSubmission {
                    selected_ids: vec![a1],
                    ..Default::default()
                },
                &ctx
            )
            .is_correct
        );

        let oe = Question::OpenEnded(OpenEndedQuestion {
            meta: meta("Open"),
            rubric: None,
            max_length: None,
        });
        assert!(
            evaluate_question(
                &oe,
                &AnswerSubmission {
                    text: Some("My essay".into()),
                    ..Default::default()
                },
                &ctx
            )
            .is_correct
        );
    }

    #[test]
    fn session_lifecycle_and_leaderboard() {
        let mut quiz = Quiz::new_draft("Science");
        let a1 = Uuid::new_v4();
        quiz.questions
            .push(Question::MultipleChoice(MultipleChoiceQuestion {
                meta: meta("H2O?"),
                options: vec![AnswerOption {
                    id: a1,
                    text: "Water".into(),
                    media_id: None,
                }],
                correct_answer_id: a1,
            }));

        let p1 = Participant {
            id: Uuid::new_v4(),
            name: "Alice".into(),
            kind: ParticipantType::Individual,
            color: None,
            score: 0,
        };
        let p2 = Participant {
            id: Uuid::new_v4(),
            name: "Bob".into(),
            kind: ParticipantType::Individual,
            color: None,
            score: 0,
        };
        let mut session =
            GameSession::new(quiz, GameMode::Individual, vec![p1.clone(), p2.clone()]);
        session.transition_to(GamePhase::Question).unwrap();
        session.transition_to(GamePhase::Answering).unwrap();
        session
            .submit_answer(
                p1.id,
                &AnswerSubmission {
                    selected_ids: vec![a1],
                    ..Default::default()
                },
                5_000,
            )
            .unwrap();
        session.transition_to(GamePhase::AnswerReveal).unwrap();
        let has_next = session.advance_to_next_question().unwrap();
        assert!(!has_next);
        assert_eq!(session.phase, GamePhase::Results);

        let board = session.leaderboard();
        assert_eq!(board[0].name, "Alice");
        assert!(board[0].score > board[1].score);
    }
}

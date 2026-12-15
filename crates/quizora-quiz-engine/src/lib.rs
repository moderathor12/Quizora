//! Deterministic quiz execution engine, timer, scoring, and answer evaluation.

use quizora_schema::Question;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use thiserror::Error;
use uuid::Uuid;

pub const DEFAULT_BASE_POINTS: u32 = 1000;
pub const TIME_BONUS_MULTIPLIER: f64 = 0.5;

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

/// Outcome of evaluating a submitted answer.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EvaluationResult {
    pub is_correct: bool,
    pub points_earned: u32,
    pub credit_fraction: f64,
}

/// Evaluates an answer for any supported `Question` type.
/// Full phase-3 scoring & state machine will expand this module.
pub fn evaluate_question(question: &Question, _submission: &AnswerSubmission) -> EvaluationResult {
    let _ = question;
    EvaluationResult {
        is_correct: false,
        points_earned: 0,
        credit_fraction: 0.0,
    }
}

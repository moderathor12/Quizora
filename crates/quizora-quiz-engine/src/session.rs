use crate::scoring::{evaluate_question, ScoringContext};
use crate::{AnswerSubmission, EngineError, GamePhase};
use chrono::{DateTime, Utc};
use quizora_schema::{GameMode, Question, Quiz};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Checks whether a state-machine transition is legal.
pub fn is_valid_transition(from: GamePhase, to: GamePhase) -> bool {
    matches!(
        (from, to),
        (GamePhase::Idle, GamePhase::Ready)
            | (GamePhase::Ready, GamePhase::Question)
            | (GamePhase::Question, GamePhase::Answering)
            | (GamePhase::Answering, GamePhase::AnswerReveal)
            | (
                GamePhase::AnswerReveal,
                GamePhase::Leaderboard | GamePhase::Question | GamePhase::Results
            )
            | (
                GamePhase::Leaderboard,
                GamePhase::Question | GamePhase::Results
            )
            | (GamePhase::Results, GamePhase::Idle)
    )
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ParticipantType {
    Individual,
    Team,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Participant {
    pub id: Uuid,
    pub name: String,
    pub kind: ParticipantType,
    pub color: Option<String>,
    pub score: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnswerRecord {
    pub participant_id: Uuid,
    pub question_id: Uuid,
    pub is_correct: bool,
    pub points_earned: u32,
    pub response_time_ms: u64,
    pub submitted_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TimerState {
    pub duration_seconds: u32,
    pub remaining_ms: u64,
    pub is_running: bool,
}

impl TimerState {
    pub fn new(duration_seconds: u32) -> Self {
        Self {
            duration_seconds,
            remaining_ms: u64::from(duration_seconds) * 1000,
            is_running: false,
        }
    }

    pub fn start(&mut self) {
        self.is_running = true;
    }

    pub fn pause(&mut self) {
        self.is_running = false;
    }

    pub fn tick(&mut self, elapsed_ms: u64) {
        if !self.is_running {
            return;
        }
        self.remaining_ms = self.remaining_ms.saturating_sub(elapsed_ms);
        if self.remaining_ms == 0 {
            self.is_running = false;
        }
    }

    pub fn is_expired(&self) -> bool {
        self.duration_seconds > 0 && self.remaining_ms == 0
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionResultsSummary {
    pub total_questions: usize,
    pub answered_questions: usize,
    pub correct_count: usize,
    pub incorrect_count: usize,
    pub accuracy_percent: f64,
    pub total_score: u32,
    pub average_response_ms: u64,
}

#[derive(Debug, Clone)]
pub struct GameSession {
    pub id: Uuid,
    pub quiz: Quiz,
    pub game_mode: GameMode,
    pub phase: GamePhase,
    pub participants: Vec<Participant>,
    pub current_question_index: usize,
    pub answers: Vec<AnswerRecord>,
    pub timer: TimerState,
    pub started_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
}

impl GameSession {
    pub fn new(quiz: Quiz, game_mode: GameMode, participants: Vec<Participant>) -> Self {
        let first_limit = quiz
            .questions
            .first()
            .map(|q| q.meta().time_limit_seconds)
            .unwrap_or(quiz.settings.default_time_limit_seconds);

        Self {
            id: Uuid::new_v4(),
            quiz,
            game_mode,
            phase: GamePhase::Ready,
            participants,
            current_question_index: 0,
            answers: Vec::new(),
            timer: TimerState::new(first_limit),
            started_at: Utc::now(),
            completed_at: None,
        }
    }

    pub fn transition_to(&mut self, next: GamePhase) -> Result<(), EngineError> {
        if !is_valid_transition(self.phase, next) {
            return Err(EngineError::InvalidTransition {
                from: self.phase,
                to: next,
            });
        }
        self.phase = next;
        if next == GamePhase::Results {
            self.completed_at = Some(Utc::now());
        }
        Ok(())
    }

    pub fn current_question(&self) -> Option<&Question> {
        self.quiz.questions.get(self.current_question_index)
    }

    pub fn submit_answer(
        &mut self,
        participant_id: Uuid,
        submission: &AnswerSubmission,
        response_time_ms: u64,
    ) -> Result<AnswerRecord, EngineError> {
        let question = self
            .current_question()
            .ok_or_else(|| EngineError::QuestionNotFound(Uuid::nil()))?
            .clone();

        let ctx = ScoringContext {
            time_limit_ms: u64::from(question.meta().time_limit_seconds) * 1000,
            response_time_ms,
            time_bonus_enabled: self.quiz.settings.time_bonus_scoring,
        };

        let eval = evaluate_question(&question, submission, &ctx);

        if let Some(p) = self
            .participants
            .iter_mut()
            .find(|p| p.id == participant_id)
        {
            p.score = p.score.saturating_add(eval.points_earned);
        }

        let record = AnswerRecord {
            participant_id,
            question_id: question.id(),
            is_correct: eval.is_correct,
            points_earned: eval.points_earned,
            response_time_ms,
            submitted_at: Utc::now(),
        };
        self.answers.push(record.clone());
        Ok(record)
    }

    pub fn advance_to_next_question(&mut self) -> Result<bool, EngineError> {
        if self.current_question_index + 1 < self.quiz.questions.len() {
            self.current_question_index += 1;
            let limit = self.quiz.questions[self.current_question_index]
                .meta()
                .time_limit_seconds;
            self.timer = TimerState::new(limit);
            self.transition_to(GamePhase::Question)?;
            Ok(true)
        } else {
            self.transition_to(GamePhase::Results)?;
            Ok(false)
        }
    }

    /// Deterministic leaderboard sorted by score descending, then name ascending.
    pub fn leaderboard(&self) -> Vec<Participant> {
        let mut sorted = self.participants.clone();
        sorted.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.name.cmp(&b.name)));
        sorted
    }

    pub fn summary(&self) -> SessionResultsSummary {
        let answered = self.answers.len();
        let correct = self.answers.iter().filter(|a| a.is_correct).count();
        let incorrect = answered.saturating_sub(correct);
        let total_score = self.participants.iter().map(|p| p.score).sum();
        let total_time: u64 = self.answers.iter().map(|a| a.response_time_ms).sum();
        let avg_ms = if answered > 0 {
            total_time / answered as u64
        } else {
            0
        };
        let accuracy = if answered > 0 {
            (correct as f64 / answered as f64) * 100.0
        } else {
            0.0
        };
        SessionResultsSummary {
            total_questions: self.quiz.questions.len(),
            answered_questions: answered,
            correct_count: correct,
            incorrect_count: incorrect,
            accuracy_percent: accuracy,
            total_score,
            average_response_ms: avg_ms,
        }
    }
}

//! Shared presentation controller used by both Quizora Viewer and Studio Preview.

use quizora_quiz_engine::GamePhase;
use quizora_schema::Quiz;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct PresentationState {
    pub quiz_id: Uuid,
    pub quiz_title: String,
    pub phase: GamePhase,
    pub current_index: usize,
    pub total_questions: usize,
}

impl PresentationState {
    pub fn from_quiz(quiz: &Quiz) -> Self {
        Self {
            quiz_id: quiz.id,
            quiz_title: quiz.title.clone(),
            phase: GamePhase::Ready,
            current_index: 0,
            total_questions: quiz.questions.len(),
        }
    }
}

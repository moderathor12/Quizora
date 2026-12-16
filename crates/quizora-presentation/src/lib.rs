//! Shared presentation controller used by both Quizora Viewer and Studio Preview.

use quizora_quiz_engine::{
    AnswerRecord, AnswerSubmission, EngineError, GamePhase, GameSession, Participant,
    ParticipantType, SessionResultsSummary,
};
use quizora_schema::{GameMode, Question, Quiz};
use uuid::Uuid;

/// Unified presentation controller driving both Quizora Viewer and Studio Preview.
#[derive(Debug, Clone)]
pub struct PresentationController {
    pub session: GameSession,
    pub active_participant_id: Uuid,
    pub last_evaluation: Option<AnswerRecord>,
}

impl PresentationController {
    pub fn from_quiz(quiz: Quiz, mode: GameMode, participant_name: impl Into<String>) -> Self {
        let participant = Participant {
            id: Uuid::new_v4(),
            name: participant_name.into(),
            kind: match mode {
                GameMode::Team => ParticipantType::Team,
                _ => ParticipantType::Individual,
            },
            color: None,
            score: 0,
        };
        let pid = participant.id;
        let session = GameSession::new(quiz, mode, vec![participant]);
        Self {
            session,
            active_participant_id: pid,
            last_evaluation: None,
        }
    }

    pub fn phase(&self) -> GamePhase {
        self.session.phase
    }

    pub fn current_question(&self) -> Option<&Question> {
        self.session.current_question()
    }

    pub fn current_index(&self) -> usize {
        self.session.current_question_index
    }

    pub fn total_questions(&self) -> usize {
        self.session.quiz.questions.len()
    }

    pub fn remaining_seconds(&self) -> u32 {
        self.session.timer.remaining_ms.div_ceil(1000) as u32
    }

    pub fn start_question(&mut self) -> Result<(), EngineError> {
        if self.session.phase == GamePhase::Ready {
            self.session.transition_to(GamePhase::Question)?;
        }
        if self.session.phase == GamePhase::Question {
            self.session.transition_to(GamePhase::Answering)?;
        }
        self.session.timer.start();
        self.last_evaluation = None;
        Ok(())
    }

    pub fn submit_answer(
        &mut self,
        submission: &AnswerSubmission,
    ) -> Result<AnswerRecord, EngineError> {
        self.session.timer.pause();
        let limit_ms = u64::from(self.session.timer.duration_seconds) * 1000;
        let elapsed_ms = limit_ms.saturating_sub(self.session.timer.remaining_ms);
        let record =
            self.session
                .submit_answer(self.active_participant_id, submission, elapsed_ms)?;
        self.last_evaluation = Some(record.clone());
        if self.session.phase == GamePhase::Answering {
            self.session.transition_to(GamePhase::AnswerReveal)?;
        }
        Ok(record)
    }

    pub fn tick(&mut self, elapsed_ms: u64) -> Result<bool, EngineError> {
        if self.session.phase != GamePhase::Answering {
            return Ok(false);
        }
        self.session.timer.tick(elapsed_ms);
        if self.session.timer.is_expired() {
            let _ = self.submit_answer(&AnswerSubmission::default())?;
            return Ok(true);
        }
        Ok(false)
    }

    pub fn next_question(&mut self) -> Result<bool, EngineError> {
        self.last_evaluation = None;
        let has_next = self.session.advance_to_next_question()?;
        if has_next {
            self.session.transition_to(GamePhase::Answering)?;
            self.session.timer.start();
        }
        Ok(has_next)
    }

    pub fn restart(&mut self) {
        let quiz = self.session.quiz.clone();
        let mode = self.session.game_mode;
        let name = self
            .session
            .participants
            .first()
            .map(|p| p.name.clone())
            .unwrap_or_else(|| "Player 1".to_string());
        *self = Self::from_quiz(quiz, mode, name);
    }

    pub fn leaderboard(&self) -> Vec<Participant> {
        self.session.leaderboard()
    }

    pub fn summary(&self) -> SessionResultsSummary {
        self.session.summary()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use quizora_schema::question::{
        AnswerOption, Difficulty, MultipleChoiceQuestion, QuestionMeta,
    };

    #[test]
    fn presentation_flow_and_timeout() {
        let mut quiz = Quiz::new_draft("Demo");
        let a1 = Uuid::new_v4();
        quiz.questions
            .push(Question::MultipleChoice(MultipleChoiceQuestion {
                meta: QuestionMeta {
                    id: Uuid::new_v4(),
                    text: "Q1".into(),
                    media_id: None,
                    points: 1000,
                    time_limit_seconds: 10,
                    explanation: Some("Because".into()),
                    order: 0,
                    difficulty: Difficulty::Easy,
                    randomize_options: false,
                },
                options: vec![AnswerOption {
                    id: a1,
                    text: "Yes".into(),
                    media_id: None,
                }],
                correct_answer_id: a1,
            }));

        let mut ctrl = PresentationController::from_quiz(quiz, GameMode::Individual, "Class");
        assert_eq!(ctrl.phase(), GamePhase::Ready);
        ctrl.start_question().unwrap();
        assert_eq!(ctrl.phase(), GamePhase::Answering);

        let expired = ctrl.tick(10_000).unwrap();
        assert!(expired);
        assert_eq!(ctrl.phase(), GamePhase::AnswerReveal);
        assert!(!ctrl.next_question().unwrap());
        assert_eq!(ctrl.phase(), GamePhase::Results);

        ctrl.restart();
        assert_eq!(ctrl.phase(), GamePhase::Ready);
        assert_eq!(ctrl.summary().total_score, 0);
    }
}

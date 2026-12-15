//! Strongly typed Quizora 2.0 domain schema and validation rules.
//! Preserves `.quizx` v1.0 JSON compatibility (`camelCase` field names).

pub mod question;
pub mod validation;

pub use question::{
    AnswerOption, Difficulty, FillInTheBlankQuestion, ImageQuestion, MatchingPair,
    MatchingPairsQuestion, MultipleChoiceQuestion, MultipleSelectQuestion, OpenEndedQuestion,
    OrderingItem, OrderingQuestion, PollQuestion, Question, QuestionKind, ShortAnswerQuestion,
    TrueFalseAnswer, TrueFalseQuestion,
};
pub use validation::{validate_question, validate_quiz, ValidationIssue};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Supported media asset categories.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaType {
    Image,
    Audio,
    Video,
}

/// Media asset referenced by a quiz or question.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaAsset {
    pub id: Uuid,
    #[serde(rename = "type")]
    pub media_type: MediaType,
    pub path: String,
    pub mime_type: String,
    pub size_bytes: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub original_filename: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
}

/// Supported game / presentation modes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GameMode {
    Individual,
    Team,
    SelfPaced,
}

/// Built-in presentation theme identifiers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QuizThemeId {
    ClassicBlue,
    Midnight,
    MinimalLight,
    Neon,
    Classroom,
}

/// Theme configuration stored with a quiz.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuizTheme {
    pub id: QuizThemeId,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub primary_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub surface_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accent_color: Option<String>,
}

/// Quiz-level playback and scoring settings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuizSettings {
    #[serde(default)]
    pub shuffle_questions: bool,
    #[serde(default = "default_true")]
    pub shuffle_answers: bool,
    #[serde(default = "default_time_limit")]
    pub default_time_limit_seconds: u32,
    #[serde(default = "default_points")]
    pub default_points: u32,
    #[serde(default = "default_true")]
    pub time_bonus_scoring: bool,
    #[serde(default = "default_game_modes")]
    pub available_game_modes: Vec<GameMode>,
    #[serde(default = "default_true")]
    pub show_correct_answer: bool,
    #[serde(default = "default_true")]
    pub show_explanation: bool,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub theme: Option<QuizTheme>,
    #[serde(default = "default_language")]
    pub language: String,
}

impl Default for QuizSettings {
    fn default() -> Self {
        Self {
            shuffle_questions: false,
            shuffle_answers: true,
            default_time_limit_seconds: default_time_limit(),
            default_points: default_points(),
            time_bonus_scoring: true,
            available_game_modes: default_game_modes(),
            show_correct_answer: true,
            show_explanation: true,
            sound_enabled: true,
            theme: None,
            language: default_language(),
        }
    }
}

/// Lifecycle status of a quiz in Studio.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum QuizStatus {
    #[default]
    Draft,
    Ready,
    Archived,
}

/// Canonical Quiz aggregate document.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Quiz {
    pub id: Uuid,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub category: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cover_media_id: Option<Uuid>,
    #[serde(default)]
    pub status: QuizStatus,
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(default)]
    pub settings: QuizSettings,
    #[serde(default)]
    pub questions: Vec<Question>,
    #[serde(default)]
    pub media_assets: Vec<MediaAsset>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    #[serde(default = "default_schema_version")]
    pub schema_version: String,
}

impl Quiz {
    /// Creates a new empty draft quiz with sensible defaults.
    pub fn new_draft(title: impl Into<String>) -> Self {
        let now = Utc::now();
        Self {
            id: Uuid::new_v4(),
            title: title.into(),
            description: None,
            author: None,
            category: None,
            tags: Vec::new(),
            cover_media_id: None,
            status: QuizStatus::Draft,
            language: default_language(),
            settings: QuizSettings::default(),
            questions: Vec::new(),
            media_assets: Vec::new(),
            created_at: now,
            updated_at: now,
            schema_version: default_schema_version(),
        }
    }
}

fn default_true() -> bool {
    true
}

fn default_time_limit() -> u32 {
    30
}

fn default_points() -> u32 {
    1000
}

fn default_game_modes() -> Vec<GameMode> {
    vec![GameMode::Individual, GameMode::Team, GameMode::SelfPaced]
}

fn default_language() -> String {
    "en".to_string()
}

fn default_schema_version() -> String {
    "2.0.0".to_string()
}

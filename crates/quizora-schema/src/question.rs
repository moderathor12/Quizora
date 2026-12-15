use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Question difficulty level for Studio inspector & filtering.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Difficulty {
    Easy,
    #[default]
    Medium,
    Hard,
}

/// Answer option used in choice-based and poll questions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnswerOption {
    pub id: Uuid,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub media_id: Option<Uuid>,
}

/// True / False canonical answer value.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TrueFalseAnswer {
    True,
    False,
}

/// Matching pair item.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchingPair {
    pub id: Uuid,
    pub left: String,
    pub right: String,
}

/// Ordering / sequence item.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderingItem {
    pub id: Uuid,
    pub text: String,
    /// Zero-based canonical position in the correct sequence.
    pub correct_position: usize,
}

/// Common metadata shared by all question types.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionMeta {
    pub id: Uuid,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub media_id: Option<Uuid>,
    #[serde(default = "default_points")]
    pub points: u32,
    #[serde(default = "default_time_limit")]
    pub time_limit_seconds: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub explanation: Option<String>,
    #[serde(default)]
    pub order: usize,
    #[serde(default)]
    pub difficulty: Difficulty,
    #[serde(default)]
    pub randomize_options: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MultipleChoiceQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    pub options: Vec<AnswerOption>,
    pub correct_answer_id: Uuid,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrueFalseQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    pub correct_answer: TrueFalseAnswer,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MultipleSelectQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    pub options: Vec<AnswerOption>,
    pub correct_answer_ids: Vec<Uuid>,
    #[serde(default)]
    pub allow_partial_credit: bool,
}

/// Legacy v1.0 image question (image + multiple-choice options).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    pub options: Vec<AnswerOption>,
    pub correct_answer_id: Uuid,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortAnswerQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    pub accepted_answers: Vec<String>,
    #[serde(default)]
    pub case_sensitive: bool,
    #[serde(default = "default_true")]
    pub normalize_whitespace: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FillInTheBlankQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    pub accepted_answers: Vec<String>,
    #[serde(default)]
    pub case_sensitive: bool,
    #[serde(default = "default_true")]
    pub normalize_whitespace: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchingPairsQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    pub pairs: Vec<MatchingPair>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderingQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    pub items: Vec<OrderingItem>,
    #[serde(default)]
    pub allow_partial_credit: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PollQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    pub options: Vec<AnswerOption>,
    #[serde(default)]
    pub allow_multiple_selections: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenEndedQuestion {
    #[serde(flatten)]
    pub meta: QuestionMeta,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rubric: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_length: Option<usize>,
}

/// Discriminant enum for UI pickers and filtering.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QuestionKind {
    MultipleChoice,
    TrueFalse,
    MultipleSelect,
    ShortAnswer,
    FillInTheBlank,
    MatchingPairs,
    Ordering,
    Poll,
    OpenEnded,
    ImageQuestion,
}

/// Strongly typed discriminated union of all Quizora question types.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Question {
    MultipleChoice(MultipleChoiceQuestion),
    TrueFalse(TrueFalseQuestion),
    MultipleSelect(MultipleSelectQuestion),
    ImageQuestion(ImageQuestion),
    ShortAnswer(ShortAnswerQuestion),
    FillInTheBlank(FillInTheBlankQuestion),
    MatchingPairs(MatchingPairsQuestion),
    Ordering(OrderingQuestion),
    Poll(PollQuestion),
    OpenEnded(OpenEndedQuestion),
}

impl Question {
    pub fn meta(&self) -> &QuestionMeta {
        match self {
            Self::MultipleChoice(q) => &q.meta,
            Self::TrueFalse(q) => &q.meta,
            Self::MultipleSelect(q) => &q.meta,
            Self::ImageQuestion(q) => &q.meta,
            Self::ShortAnswer(q) => &q.meta,
            Self::FillInTheBlank(q) => &q.meta,
            Self::MatchingPairs(q) => &q.meta,
            Self::Ordering(q) => &q.meta,
            Self::Poll(q) => &q.meta,
            Self::OpenEnded(q) => &q.meta,
        }
    }

    pub fn meta_mut(&mut self) -> &mut QuestionMeta {
        match self {
            Self::MultipleChoice(q) => &mut q.meta,
            Self::TrueFalse(q) => &mut q.meta,
            Self::MultipleSelect(q) => &mut q.meta,
            Self::ImageQuestion(q) => &mut q.meta,
            Self::ShortAnswer(q) => &mut q.meta,
            Self::FillInTheBlank(q) => &mut q.meta,
            Self::MatchingPairs(q) => &mut q.meta,
            Self::Ordering(q) => &mut q.meta,
            Self::Poll(q) => &mut q.meta,
            Self::OpenEnded(q) => &mut q.meta,
        }
    }

    pub fn kind(&self) -> QuestionKind {
        match self {
            Self::MultipleChoice(_) => QuestionKind::MultipleChoice,
            Self::TrueFalse(_) => QuestionKind::TrueFalse,
            Self::MultipleSelect(_) => QuestionKind::MultipleSelect,
            Self::ImageQuestion(_) => QuestionKind::ImageQuestion,
            Self::ShortAnswer(_) => QuestionKind::ShortAnswer,
            Self::FillInTheBlank(_) => QuestionKind::FillInTheBlank,
            Self::MatchingPairs(_) => QuestionKind::MatchingPairs,
            Self::Ordering(_) => QuestionKind::Ordering,
            Self::Poll(_) => QuestionKind::Poll,
            Self::OpenEnded(_) => QuestionKind::OpenEnded,
        }
    }

    pub fn id(&self) -> Uuid {
        self.meta().id
    }
}

fn default_points() -> u32 {
    1000
}

fn default_time_limit() -> u32 {
    30
}

fn default_true() -> bool {
    true
}

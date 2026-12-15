//! `.quizx` archive format reader, writer, and security validator.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

pub const QUIZX_FORMAT_NAME: &str = "quizora-quizx";
pub const QUIZX_FORMAT_VERSION_MAJOR: u64 = 1;
pub const QUIZX_FORMAT_VERSION_MINOR: u64 = 0;
pub const QUIZX_FORMAT_VERSION: &str = "1.0";

pub const MAX_COMPRESSED_BYTES: u64 = 500 * 1024 * 1024;
pub const MAX_UNCOMPRESSED_BYTES: u64 = 1024 * 1024 * 1024;
pub const MAX_ENTRY_COUNT: usize = 1_000;
pub const MAX_JSON_BYTES: u64 = 10 * 1024 * 1024;
pub const MAX_PATH_LENGTH: usize = 260;

#[derive(Debug, Error)]
pub enum QuizxError {
    #[error("Invalid or unsafe archive path: {0}")]
    UnsafePath(String),
    #[error("Duplicate archive entry: {0}")]
    DuplicateEntry(String),
    #[error("Archive exceeds size or entry limits: {0}")]
    LimitExceeded(String),
    #[error("Incompatible .quizx format version: {0}")]
    VersionIncompatible(String),
    #[error("Checksum mismatch for quiz.json")]
    ChecksumMismatch,
    #[error("Malformed archive or JSON: {0}")]
    InvalidFormat(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuizxManifest {
    pub format: String,
    pub format_version: String,
    pub package_id: Uuid,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub created_at: DateTime<Utc>,
    pub exported_at: DateTime<Utc>,
    pub engine_version: String,
    pub minimum_viewer_version: String,
    pub content_file: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub checksum: Option<String>,
    pub question_count: usize,
    #[serde(default)]
    pub has_media: bool,
}

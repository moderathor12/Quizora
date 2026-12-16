//! `.quizx` archive format reader, atomic writer, and security validator.

pub mod reader;
pub mod security;
pub mod writer;

pub use reader::{
    read_quizx_bytes, read_quizx_bytes_with_limits, read_quizx_file, read_quizx_file_with_limits,
};
pub use writer::write_quizx_atomic;

use chrono::{DateTime, Utc};
use quizora_schema::Quiz;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use thiserror::Error;
use uuid::Uuid;

pub const QUIZX_FORMAT_NAME: &str = "quizora-quizx";
pub const QUIZX_FORMAT_VERSION_MAJOR: u64 = 1;
pub const QUIZX_FORMAT_VERSION_MINOR: u64 = 0;
pub const QUIZX_FORMAT_VERSION: &str = "1.0";
pub const QUIZX_CONTENT_FILE: &str = "quiz.json";

/// Explicit configurable resource limits for `.quizx` archive validation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct QuizxLimits {
    pub max_compressed_bytes: u64,
    pub max_uncompressed_bytes: u64,
    pub max_entry_count: usize,
    pub max_json_bytes: u64,
    pub max_asset_bytes: u64,
    pub max_path_length: usize,
    pub max_compression_ratio: u64,
    pub ratio_check_min_bytes: u64,
}

impl Default for QuizxLimits {
    fn default() -> Self {
        Self {
            max_compressed_bytes: 500 * 1024 * 1024,    // 500 MB
            max_uncompressed_bytes: 1024 * 1024 * 1024, // 1 GB
            max_entry_count: 1_000,
            max_json_bytes: 10 * 1024 * 1024, // 10 MB per JSON file
            max_asset_bytes: 250 * 1024 * 1024, // 250 MB per media asset
            max_path_length: 260,
            max_compression_ratio: 100,
            ratio_check_min_bytes: 1024 * 1024, // 1 MB
        }
    }
}

#[derive(Debug, Error)]
pub enum QuizxError {
    #[error("Invalid archive: {0}")]
    InvalidArchive(String),
    #[error("Unsupported .quizx version: {0}")]
    UnsupportedVersion(String),
    #[error("Corrupted file: {0}")]
    CorruptedFile(String),
    #[error("Missing required content: {0}")]
    MissingRequiredContent(String),
    #[error("Resource limit exceeded: {0}")]
    ResourceLimitExceeded(String),
    #[error("Invalid quiz schema: {0}")]
    InvalidQuizSchema(String),
    #[error("Invalid or unsafe archive path: {0}")]
    UnsafePath(String),
    #[error("Duplicate archive entry: {0}")]
    DuplicateEntry(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

impl QuizxError {
    /// Returns a clean, user-facing error message suitable for Studio/Viewer UI.
    pub fn user_message(&self) -> String {
        match self {
            Self::InvalidArchive(msg) => format!("The .quizx archive is invalid: {msg}"),
            Self::UnsupportedVersion(v) => {
                format!("Unsupported .quizx version ({v}). Please update Quizora.")
            }
            Self::CorruptedFile(msg) => format!("The .quizx file appears corrupted: {msg}"),
            Self::MissingRequiredContent(item) => {
                format!("The .quizx package is missing required content: {item}")
            }
            Self::ResourceLimitExceeded(msg) => format!("Package exceeds safety limits: {msg}"),
            Self::InvalidQuizSchema(msg) => format!("Quiz data failed validation: {msg}"),
            Self::UnsafePath(p) => format!("Blocked unsafe archive path: {p}"),
            Self::DuplicateEntry(p) => format!("Blocked duplicate archive entry: {p}"),
            Self::Io(_) => "Could not read or write the .quizx file on disk.".to_string(),
        }
    }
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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QuizxWarning {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone)]
pub struct LoadedQuizxPackage {
    pub manifest: QuizxManifest,
    pub quiz: Quiz,
    pub assets: HashMap<String, Vec<u8>>,
    pub warnings: Vec<QuizxWarning>,
}

//! `.quizx` archive format reader, atomic writer, and security validator.

pub mod reader;
pub mod security;
pub mod writer;

pub use reader::{read_quizx_bytes, read_quizx_file};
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

pub const MAX_COMPRESSED_BYTES: u64 = 500 * 1024 * 1024;
pub const MAX_UNCOMPRESSED_BYTES: u64 = 1024 * 1024 * 1024;
pub const MAX_ENTRY_COUNT: usize = 1_000;
pub const MAX_JSON_BYTES: u64 = 10 * 1024 * 1024;
pub const MAX_PATH_LENGTH: usize = 260;
pub const MAX_COMPRESSION_RATIO: u64 = 100;
pub const RATIO_CHECK_MIN_BYTES: u64 = 1024 * 1024;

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

#[cfg(test)]
mod tests {
    use super::*;
    use quizora_schema::question::{
        AnswerOption, Difficulty, MultipleChoiceQuestion, QuestionMeta,
    };
    use quizora_schema::Question;
    use std::io::{Cursor, Write};
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    fn sample_quiz() -> Quiz {
        let mut quiz = Quiz::new_draft("History 101");
        let a1 = Uuid::new_v4();
        quiz.questions
            .push(Question::MultipleChoice(MultipleChoiceQuestion {
                meta: QuestionMeta {
                    id: Uuid::new_v4(),
                    text: "Year?".into(),
                    media_id: None,
                    points: 1000,
                    time_limit_seconds: 30,
                    explanation: None,
                    order: 0,
                    difficulty: Difficulty::Easy,
                    randomize_options: false,
                },
                options: vec![AnswerOption {
                    id: a1,
                    text: "2026".into(),
                    media_id: None,
                }],
                correct_answer_id: a1,
            }));
        quiz
    }

    #[test]
    fn round_trip_export_and_import() {
        let dir = tempfile::tempdir().unwrap();
        let file_path = dir.path().join("sample.quizx");
        let quiz = sample_quiz();
        let mut assets = HashMap::new();
        assets.insert("assets/images/logo.png".into(), vec![1, 2, 3, 4]);

        let manifest = write_quizx_atomic(&file_path, &quiz, &assets).unwrap();
        assert_eq!(manifest.question_count, 1);

        let loaded = read_quizx_file(&file_path).unwrap();
        assert_eq!(loaded.quiz.title, "History 101");
        assert_eq!(
            loaded.assets.get("assets/images/logo.png").unwrap(),
            &vec![1, 2, 3, 4]
        );
        assert!(loaded.warnings.is_empty());
    }

    #[test]
    fn rejects_path_traversal_and_forbidden_extensions() {
        for bad_path in [
            "../evil.txt",
            "assets/images/../../evil.png",
            "assets/images/payload.exe",
            "assets/images/script.js",
            "index.html",
            "C:\\windows\\system32\\cmd.exe",
        ] {
            let mut buf = Cursor::new(Vec::new());
            {
                let mut zip = ZipWriter::new(&mut buf);
                zip.start_file(bad_path, SimpleFileOptions::default())
                    .unwrap();
                zip.write_all(b"evil").unwrap();
                zip.finish().unwrap();
            }
            let err = read_quizx_bytes(buf.get_ref()).unwrap_err();
            assert!(
                matches!(err, QuizxError::UnsafePath(_)),
                "Expected UnsafePath for {bad_path}, got {err:?}"
            );
        }
    }

    #[test]
    fn rejects_checksum_mismatch() {
        let dir = tempfile::tempdir().unwrap();
        let file_path = dir.path().join("tampered.quizx");
        let quiz = sample_quiz();
        let manifest = write_quizx_atomic(&file_path, &quiz, &HashMap::new()).unwrap();

        let mut bad_manifest = manifest;
        bad_manifest.checksum = Some("0".repeat(64));

        let mut buf = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut buf);
            zip.start_file("manifest.json", SimpleFileOptions::default())
                .unwrap();
            zip.write_all(&serde_json::to_vec(&bad_manifest).unwrap())
                .unwrap();
            zip.start_file("quiz.json", SimpleFileOptions::default())
                .unwrap();
            zip.write_all(&serde_json::to_vec(&quiz).unwrap()).unwrap();
            zip.finish().unwrap();
        }
        let err = read_quizx_bytes(buf.get_ref()).unwrap_err();
        assert!(matches!(err, QuizxError::ChecksumMismatch));
    }

    #[test]
    fn rejects_incompatible_major_version() {
        let quiz = sample_quiz();
        let mut manifest = QuizxManifest {
            format: QUIZX_FORMAT_NAME.into(),
            format_version: "2.0".into(),
            package_id: quiz.id,
            title: quiz.title.clone(),
            author: None,
            description: None,
            created_at: quiz.created_at,
            exported_at: quiz.updated_at,
            engine_version: "2.0.0".into(),
            minimum_viewer_version: "2.0.0".into(),
            content_file: QUIZX_CONTENT_FILE.into(),
            checksum: None,
            question_count: 1,
            has_media: false,
        };
        let quiz_bytes = serde_json::to_vec(&quiz).unwrap();
        manifest.checksum = Some(quizora_media::sha256_hex(&quiz_bytes));

        let mut buf = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut buf);
            zip.start_file("manifest.json", SimpleFileOptions::default())
                .unwrap();
            zip.write_all(&serde_json::to_vec(&manifest).unwrap())
                .unwrap();
            zip.start_file("quiz.json", SimpleFileOptions::default())
                .unwrap();
            zip.write_all(&quiz_bytes).unwrap();
            zip.finish().unwrap();
        }
        let err = read_quizx_bytes(buf.get_ref()).unwrap_err();
        assert!(matches!(err, QuizxError::VersionIncompatible(_)));
    }
}

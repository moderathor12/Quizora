//! High-level `.quizx` import/export orchestration and atomic file replacement.

use thiserror::Error;

#[derive(Debug, Error)]
pub enum ImportExportError {
    #[error("Package error: {0}")]
    Quizx(#[from] quizora_quizx::QuizxError),
    #[error("Storage error: {0}")]
    Storage(#[from] quizora_storage::StorageError),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

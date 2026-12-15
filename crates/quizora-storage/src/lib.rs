//! SQLite persistence layer with versioned migrations, CRUD repositories, and backup/restore.

pub mod backup;
pub mod migrations;
pub mod studio_repo;
pub mod viewer_repo;

pub use backup::{backup_database, restore_database};
pub use migrations::{run_migrations, CURRENT_SCHEMA_VERSION};

use rusqlite::Connection;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("Serialization error: {0}")]
    Serde(#[from] serde_json::Error),
    #[error("Record not found: {0}")]
    NotFound(String),
    #[error("I/O error: {0}")]
    Io(String),
}

/// Opens a SQLite database with WAL mode, foreign keys enabled, and runs pending migrations.
pub fn open_and_migrate(path: &Path) -> Result<Connection, StorageError> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .map_err(|e| StorageError::Io(format!("Failed to create DB directory: {e}")))?;
        }
    }
    let mut conn = Connection::open(path)?;
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;
    run_migrations(&mut conn)?;
    Ok(conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use quizora_schema::question::{
        AnswerOption, Difficulty, MultipleChoiceQuestion, QuestionMeta,
    };
    use quizora_schema::{MediaAsset, MediaType, Question, Quiz};
    use studio_repo::{
        delete_quiz, list_quizzes, load_media_bytes, load_quiz, record_recent_activity,
        save_media_asset, save_quiz, set_quiz_favorite,
    };
    use uuid::Uuid;
    use viewer_repo::{
        list_recent_sessions, save_session, QuestionResultInput, SaveSessionInput,
        SessionParticipantInput,
    };

    #[test]
    fn studio_crud_and_cascade_delete() {
        let mut conn = open_and_migrate(Path::new(":memory:")).unwrap();
        let mut quiz = Quiz::new_draft("Physics");
        quiz.category = Some("Science".into());
        quiz.tags = vec!["mechanics".into(), "grade-10".into()];

        let opt_id = Uuid::new_v4();
        quiz.questions
            .push(Question::MultipleChoice(MultipleChoiceQuestion {
                meta: QuestionMeta {
                    id: Uuid::new_v4(),
                    text: "Unit of force?".into(),
                    media_id: None,
                    points: 1000,
                    time_limit_seconds: 30,
                    explanation: Some("Newton".into()),
                    order: 0,
                    difficulty: Difficulty::Easy,
                    randomize_options: false,
                },
                options: vec![AnswerOption {
                    id: opt_id,
                    text: "Newton".into(),
                    media_id: None,
                }],
                correct_answer_id: opt_id,
            }));

        save_quiz(&mut conn, &quiz).unwrap();
        let asset = MediaAsset {
            id: Uuid::new_v4(),
            media_type: MediaType::Image,
            path: "assets/images/force.png".into(),
            mime_type: "image/png".into(),
            size_bytes: 4,
            original_filename: Some("force.png".into()),
            sha256: None,
        };
        save_media_asset(&conn, Some(quiz.id), &asset, &[1, 2, 3, 4]).unwrap();

        let loaded = load_quiz(&conn, quiz.id).unwrap();
        assert_eq!(loaded.title, "Physics");
        assert_eq!(loaded.questions.len(), 1);
        assert_eq!(loaded.tags.len(), 2);
        assert_eq!(loaded.media_assets.len(), 1);
        assert_eq!(load_media_bytes(&conn, asset.id).unwrap(), vec![1, 2, 3, 4]);

        set_quiz_favorite(&conn, quiz.id, true).unwrap();
        let list = list_quizzes(&conn, false).unwrap();
        assert_eq!(list.len(), 1);
        assert!(list[0].is_favorite);

        record_recent_activity(&conn, &quiz.id.to_string(), "quiz", &quiz.title, None).unwrap();

        delete_quiz(&conn, quiz.id).unwrap();
        assert!(list_quizzes(&conn, true).unwrap().is_empty());
        assert!(load_media_bytes(&conn, asset.id).is_err());
    }

    #[test]
    fn backup_and_restore_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        let db_path = dir.path().join("main.db");
        let backup_path = dir.path().join("backup.db");

        let mut conn = open_and_migrate(&db_path).unwrap();
        let quiz = Quiz::new_draft("Backup Test");
        save_quiz(&mut conn, &quiz).unwrap();
        backup_database(&conn, &backup_path).unwrap();

        delete_quiz(&conn, quiz.id).unwrap();
        assert!(list_quizzes(&conn, true).unwrap().is_empty());

        restore_database(&backup_path, &mut conn).unwrap();
        let restored = list_quizzes(&conn, true).unwrap();
        assert_eq!(restored.len(), 1);
        assert_eq!(restored[0].title, "Backup Test");
    }

    #[test]
    fn viewer_session_persistence() {
        let mut conn = open_and_migrate(Path::new(":memory:")).unwrap();
        let sid = Uuid::new_v4();
        let pid = Uuid::new_v4();
        let qid = Uuid::new_v4();
        save_session(
            &mut conn,
            &SaveSessionInput {
                session_id: sid,
                package_id: Uuid::new_v4(),
                quiz_title: "Math Quiz",
                game_mode: "individual",
                started_at: Utc::now(),
                completed_at: Utc::now(),
                participants: &[SessionParticipantInput {
                    id: pid,
                    name: "Player 1".into(),
                    participant_type: "individual".into(),
                    color: None,
                    total_score: 1250,
                }],
                results: &[QuestionResultInput {
                    participant_id: pid,
                    question_id: qid,
                    selected_answers: vec!["42".into()],
                    is_correct: true,
                    points_earned: 1250,
                    response_time_ms: 4000,
                }],
            },
        )
        .unwrap();

        let sessions = list_recent_sessions(&conn, 10).unwrap();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].total_score, 1250);
    }
}

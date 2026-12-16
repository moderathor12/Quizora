//! High-level `.quizx` import/export orchestration and atomic file replacement.

use quizora_quizx::{read_quizx_file, write_quizx_atomic, LoadedQuizxPackage, QuizxManifest};
use quizora_schema::{Question, Quiz};
use quizora_storage::studio_repo::{
    load_media_bytes, load_quiz, record_recent_activity, save_media_asset, save_quiz,
};
use rusqlite::Connection;
use std::collections::HashMap;
use std::path::Path;
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum ImportExportError {
    #[error("Package error: {0}")]
    Quizx(#[from] quizora_quizx::QuizxError),
    #[error("Storage error: {0}")]
    Storage(#[from] quizora_storage::StorageError),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

impl ImportExportError {
    pub fn user_message(&self) -> String {
        match self {
            Self::Quizx(e) => e.user_message(),
            Self::Storage(_) => "Could not save or load the quiz from local storage.".to_string(),
            Self::Io(_) => "Could not read or write the .quizx file on disk.".to_string(),
        }
    }
}

/// Exports a quiz and its linked media assets from SQLite to an atomic `.quizx` file.
pub fn export_quiz_from_storage(
    conn: &Connection,
    quiz_id: Uuid,
    dest_path: &Path,
) -> Result<QuizxManifest, ImportExportError> {
    let quiz = load_quiz(conn, quiz_id)?;
    let mut assets = HashMap::new();
    for asset in &quiz.media_assets {
        if let Ok(bytes) = load_media_bytes(conn, asset.id) {
            assets.insert(asset.path.clone(), bytes);
        }
    }
    let manifest = write_quizx_atomic(dest_path, &quiz, &assets)?;
    Ok(manifest)
}

fn regenerate_question_ids(q: &mut Question, media_map: &HashMap<Uuid, Uuid>) {
    let meta = q.meta_mut();
    meta.id = Uuid::new_v4();
    if let Some(mid) = meta.media_id {
        meta.media_id = media_map.get(&mid).copied();
    }

    match q {
        Question::MultipleChoice(mc) => {
            let mut opt_map = HashMap::new();
            for opt in &mut mc.options {
                let new_id = Uuid::new_v4();
                opt_map.insert(opt.id, new_id);
                opt.id = new_id;
                if let Some(mid) = opt.media_id {
                    opt.media_id = media_map.get(&mid).copied();
                }
            }
            if let Some(&new_correct) = opt_map.get(&mc.correct_answer_id) {
                mc.correct_answer_id = new_correct;
            }
        }
        Question::ImageQuestion(iq) => {
            let mut opt_map = HashMap::new();
            for opt in &mut iq.options {
                let new_id = Uuid::new_v4();
                opt_map.insert(opt.id, new_id);
                opt.id = new_id;
                if let Some(mid) = opt.media_id {
                    opt.media_id = media_map.get(&mid).copied();
                }
            }
            if let Some(&new_correct) = opt_map.get(&iq.correct_answer_id) {
                iq.correct_answer_id = new_correct;
            }
        }
        Question::MultipleSelect(ms) => {
            let mut opt_map = HashMap::new();
            for opt in &mut ms.options {
                let new_id = Uuid::new_v4();
                opt_map.insert(opt.id, new_id);
                opt.id = new_id;
                if let Some(mid) = opt.media_id {
                    opt.media_id = media_map.get(&mid).copied();
                }
            }
            for cid in &mut ms.correct_answer_ids {
                if let Some(&new_id) = opt_map.get(cid) {
                    *cid = new_id;
                }
            }
        }
        Question::Poll(p) => {
            for opt in &mut p.options {
                opt.id = Uuid::new_v4();
                if let Some(mid) = opt.media_id {
                    opt.media_id = media_map.get(&mid).copied();
                }
            }
        }
        Question::MatchingPairs(mp) => {
            for pair in &mut mp.pairs {
                pair.id = Uuid::new_v4();
            }
        }
        Question::Ordering(ord) => {
            for item in &mut ord.items {
                item.id = Uuid::new_v4();
            }
        }
        Question::TrueFalse(_)
        | Question::ShortAnswer(_)
        | Question::FillInTheBlank(_)
        | Question::OpenEnded(_) => {}
    }
}

/// Imports a `.quizx` package into Studio SQLite storage safely.
/// If a quiz with the same ID already exists, assigns a fresh quiz ID and fresh nested IDs
/// so existing quizzes' media and answer ownership is never overwritten.
pub fn import_quizx_to_storage(
    conn: &mut Connection,
    src_path: &Path,
) -> Result<(Quiz, LoadedQuizxPackage), ImportExportError> {
    let loaded = read_quizx_file(src_path)?;
    let mut quiz = loaded.quiz.clone();

    if load_quiz(conn, quiz.id).is_ok() {
        quiz.id = Uuid::new_v4();
        let mut id_map = HashMap::new();
        for asset in &mut quiz.media_assets {
            let new_id = Uuid::new_v4();
            id_map.insert(asset.id, new_id);
            asset.id = new_id;
        }
        if let Some(cover) = quiz.cover_media_id {
            quiz.cover_media_id = id_map.get(&cover).copied();
        }
        for q in &mut quiz.questions {
            regenerate_question_ids(q, &id_map);
        }
    }

    save_quiz(conn, &quiz)?;
    for asset in &quiz.media_assets {
        if let Some(bytes) = loaded.assets.get(&asset.path) {
            save_media_asset(conn, Some(quiz.id), asset, bytes)?;
        }
    }

    record_recent_activity(
        conn,
        &quiz.id.to_string(),
        "quiz",
        &quiz.title,
        Some(&src_path.display().to_string()),
    )?;

    Ok((quiz, loaded))
}

#[cfg(test)]
mod tests {
    use super::*;
    use quizora_schema::question::{
        AnswerOption, Difficulty, MultipleChoiceQuestion, QuestionMeta,
    };
    use quizora_schema::Question;
    use quizora_storage::open_and_migrate;

    #[test]
    fn export_and_reimport_preserves_isolation() {
        let mut conn = open_and_migrate(Path::new(":memory:")).unwrap();
        let mut quiz = Quiz::new_draft("Exportable");
        let a1 = Uuid::new_v4();
        quiz.questions
            .push(Question::MultipleChoice(MultipleChoiceQuestion {
                meta: QuestionMeta {
                    id: Uuid::new_v4(),
                    text: "Q1".into(),
                    media_id: None,
                    points: 1000,
                    time_limit_seconds: 30,
                    explanation: None,
                    order: 0,
                    difficulty: Difficulty::Medium,
                    randomize_options: false,
                },
                options: vec![
                    AnswerOption {
                        id: a1,
                        text: "Yes".into(),
                        media_id: None,
                    },
                    AnswerOption {
                        id: Uuid::new_v4(),
                        text: "No".into(),
                        media_id: None,
                    },
                ],
                correct_answer_id: a1,
            }));
        save_quiz(&mut conn, &quiz).unwrap();

        let dir = tempfile::tempdir().unwrap();
        let pkg_path = dir.path().join("out.quizx");
        export_quiz_from_storage(&conn, quiz.id, &pkg_path).unwrap();

        let (reimported, _) = import_quizx_to_storage(&mut conn, &pkg_path).unwrap();
        assert_ne!(reimported.id, quiz.id);
        assert_eq!(reimported.title, "Exportable");
    }
}

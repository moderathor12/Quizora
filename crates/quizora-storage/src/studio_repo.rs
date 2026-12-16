use crate::StorageError;
use chrono::{DateTime, Utc};
use quizora_schema::{MediaAsset, MediaType, Question, Quiz, QuizSettings, QuizStatus};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QuizSummary {
    pub id: Uuid,
    pub title: String,
    pub description: Option<String>,
    pub category: Option<String>,
    pub status: QuizStatus,
    pub question_count: usize,
    pub is_favorite: bool,
    pub is_archived: bool,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecentActivityItem {
    pub id: Uuid,
    pub target_id: String,
    pub target_kind: String,
    pub title: String,
    pub file_path: Option<String>,
    pub accessed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct QuizTemplateRecord {
    pub id: Uuid,
    pub title: String,
    pub category: String,
    pub description: Option<String>,
    pub quiz: Quiz,
    pub created_at: DateTime<Utc>,
}

fn status_to_str(status: QuizStatus) -> &'static str {
    match status {
        QuizStatus::Draft => "draft",
        QuizStatus::Ready => "ready",
        QuizStatus::Archived => "archived",
    }
}

fn str_to_status(s: &str) -> QuizStatus {
    match s {
        "ready" => QuizStatus::Ready,
        "archived" => QuizStatus::Archived,
        _ => QuizStatus::Draft,
    }
}

fn media_type_to_str(mt: MediaType) -> &'static str {
    match mt {
        MediaType::Image => "image",
        MediaType::Audio => "audio",
        MediaType::Video => "video",
    }
}

fn str_to_media_type(s: &str) -> MediaType {
    match s {
        "audio" => MediaType::Audio,
        "video" => MediaType::Video,
        _ => MediaType::Image,
    }
}

fn difficulty_to_str(d: quizora_schema::Difficulty) -> &'static str {
    match d {
        quizora_schema::Difficulty::Easy => "easy",
        quizora_schema::Difficulty::Medium => "medium",
        quizora_schema::Difficulty::Hard => "hard",
    }
}

fn kind_to_str(k: quizora_schema::QuestionKind) -> &'static str {
    match k {
        quizora_schema::QuestionKind::MultipleChoice => "multiple_choice",
        quizora_schema::QuestionKind::TrueFalse => "true_false",
        quizora_schema::QuestionKind::MultipleSelect => "multiple_select",
        quizora_schema::QuestionKind::ImageQuestion => "image_question",
        quizora_schema::QuestionKind::ShortAnswer => "short_answer",
        quizora_schema::QuestionKind::FillInTheBlank => "fill_in_the_blank",
        quizora_schema::QuestionKind::MatchingPairs => "matching_pairs",
        quizora_schema::QuestionKind::Ordering => "ordering",
        quizora_schema::QuestionKind::Poll => "poll",
        quizora_schema::QuestionKind::OpenEnded => "open_ended",
    }
}

/// Saves or updates a complete `Quiz` aggregate inside a single SQLite transaction.
/// If any write fails, the transaction rolls back so existing valid data is never corrupted.
pub fn save_quiz(conn: &mut Connection, quiz: &Quiz) -> Result<(), StorageError> {
    let tx = conn.transaction()?;

    let category_id: Option<String> = if let Some(cat_name) = &quiz.category {
        let trimmed = cat_name.trim();
        if trimmed.is_empty() {
            None
        } else {
            let existing: Option<String> = tx
                .query_row(
                    "SELECT id FROM categories WHERE name = ?1",
                    [trimmed],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(id) = existing {
                Some(id)
            } else {
                let id = Uuid::new_v4().to_string();
                tx.execute(
                    "INSERT INTO categories (id, name, created_at) VALUES (?1, ?2, ?3)",
                    params![id, trimmed, Utc::now().to_rfc3339()],
                )?;
                Some(id)
            }
        }
    } else {
        None
    };

    let settings_json = serde_json::to_string(&quiz.settings)?;
    tx.execute(
        r#"
        INSERT INTO quizzes (
            id, title, description, author, category_id, cover_media_id,
            status, language, settings_json, schema_version, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
        ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            description = excluded.description,
            author = excluded.author,
            category_id = excluded.category_id,
            cover_media_id = excluded.cover_media_id,
            status = excluded.status,
            language = excluded.language,
            settings_json = excluded.settings_json,
            schema_version = excluded.schema_version,
            updated_at = excluded.updated_at
        "#,
        params![
            quiz.id.to_string(),
            quiz.title,
            quiz.description,
            quiz.author,
            category_id,
            quiz.cover_media_id.map(|u| u.to_string()),
            status_to_str(quiz.status),
            quiz.language,
            settings_json,
            quiz.schema_version,
            quiz.created_at.to_rfc3339(),
            quiz.updated_at.to_rfc3339(),
        ],
    )?;

    // Sync tags
    tx.execute(
        "DELETE FROM quiz_tags WHERE quiz_id = ?1",
        [quiz.id.to_string()],
    )?;
    for tag_name in &quiz.tags {
        let trimmed = tag_name.trim();
        if trimmed.is_empty() {
            continue;
        }
        let tag_id: String = match tx
            .query_row("SELECT id FROM tags WHERE name = ?1", [trimmed], |r| {
                r.get(0)
            })
            .optional()?
        {
            Some(id) => id,
            None => {
                let id = Uuid::new_v4().to_string();
                tx.execute(
                    "INSERT INTO tags (id, name) VALUES (?1, ?2)",
                    params![id, trimmed],
                )?;
                id
            }
        };
        tx.execute(
            "INSERT OR IGNORE INTO quiz_tags (quiz_id, tag_id) VALUES (?1, ?2)",
            params![quiz.id.to_string(), tag_id],
        )?;
    }

    // Replace normalized questions & answers
    tx.execute(
        "DELETE FROM questions WHERE quiz_id = ?1",
        [quiz.id.to_string()],
    )?;
    for (idx, q) in quiz.questions.iter().enumerate() {
        let meta = q.meta();
        let payload_json = serde_json::to_string(q)?;
        tx.execute(
            r#"
            INSERT INTO questions (
                id, quiz_id, question_type, text, media_id, points,
                time_limit_seconds, explanation, sort_order, difficulty,
                randomize_options, payload_json
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
            "#,
            params![
                meta.id.to_string(),
                quiz.id.to_string(),
                kind_to_str(q.kind()),
                meta.text,
                meta.media_id.map(|u| u.to_string()),
                meta.points,
                meta.time_limit_seconds,
                meta.explanation,
                idx as i64,
                difficulty_to_str(meta.difficulty),
                i32::from(meta.randomize_options),
                payload_json,
            ],
        )?;

        insert_normalized_answers(&tx, q)?;
    }

    tx.commit()?;
    Ok(())
}

fn insert_normalized_answers(
    tx: &rusqlite::Transaction<'_>,
    q: &Question,
) -> Result<(), StorageError> {
    match q {
        Question::MultipleChoice(mc) => {
            for (idx, opt) in mc.options.iter().enumerate() {
                tx.execute(
                    "INSERT INTO answers (id, question_id, answer_text, is_correct, sort_order, media_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![
                        opt.id.to_string(),
                        mc.meta.id.to_string(),
                        opt.text,
                        i32::from(opt.id == mc.correct_answer_id),
                        idx as i64,
                        opt.media_id.map(|u| u.to_string()),
                    ],
                )?;
            }
        }
        Question::ImageQuestion(iq) => {
            for (idx, opt) in iq.options.iter().enumerate() {
                tx.execute(
                    "INSERT INTO answers (id, question_id, answer_text, is_correct, sort_order, media_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![
                        opt.id.to_string(),
                        iq.meta.id.to_string(),
                        opt.text,
                        i32::from(opt.id == iq.correct_answer_id),
                        idx as i64,
                        opt.media_id.map(|u| u.to_string()),
                    ],
                )?;
            }
        }
        Question::MultipleSelect(ms) => {
            for (idx, opt) in ms.options.iter().enumerate() {
                tx.execute(
                    "INSERT INTO answers (id, question_id, answer_text, is_correct, sort_order, media_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![
                        opt.id.to_string(),
                        ms.meta.id.to_string(),
                        opt.text,
                        i32::from(ms.correct_answer_ids.contains(&opt.id)),
                        idx as i64,
                        opt.media_id.map(|u| u.to_string()),
                    ],
                )?;
            }
        }
        Question::Poll(p) => {
            for (idx, opt) in p.options.iter().enumerate() {
                tx.execute(
                    "INSERT INTO answers (id, question_id, answer_text, is_correct, sort_order, media_id) VALUES (?1, ?2, ?3, 0, ?4, ?5)",
                    params![
                        opt.id.to_string(),
                        p.meta.id.to_string(),
                        opt.text,
                        idx as i64,
                        opt.media_id.map(|u| u.to_string()),
                    ],
                )?;
            }
        }
        _ => {}
    }
    Ok(())
}

/// Loads a full `Quiz` aggregate by ID.
pub fn load_quiz(conn: &Connection, quiz_id: Uuid) -> Result<Quiz, StorageError> {
    let id_str = quiz_id.to_string();
    let row = conn
        .query_row(
            r#"
            SELECT q.title, q.description, q.author, c.name, q.cover_media_id,
                   q.status, q.language, q.settings_json, q.schema_version,
                   q.created_at, q.updated_at
            FROM quizzes q
            LEFT JOIN categories c ON c.id = q.category_id
            WHERE q.id = ?1
            "#,
            [&id_str],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, Option<String>>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, String>(9)?,
                    r.get::<_, String>(10)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| StorageError::NotFound(format!("Quiz {quiz_id}")))?;

    let settings: QuizSettings = serde_json::from_str(&row.7)?;
    let cover_media_id = row.4.and_then(|s| Uuid::parse_str(&s).ok());
    let created_at = DateTime::parse_from_rfc3339(&row.9)
        .map(|dt| dt.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now());
    let updated_at = DateTime::parse_from_rfc3339(&row.10)
        .map(|dt| dt.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now());

    let mut tag_stmt = conn.prepare(
        "SELECT t.name FROM tags t INNER JOIN quiz_tags qt ON qt.tag_id = t.id WHERE qt.quiz_id = ?1 ORDER BY t.name ASC",
    )?;
    let tags = tag_stmt
        .query_map([&id_str], |r| r.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;

    let mut q_stmt = conn
        .prepare("SELECT payload_json FROM questions WHERE quiz_id = ?1 ORDER BY sort_order ASC")?;
    let questions = q_stmt
        .query_map([&id_str], |r| r.get::<_, String>(0))?
        .map(|res| {
            let json = res?;
            serde_json::from_str::<Question>(&json).map_err(StorageError::from)
        })
        .collect::<Result<Vec<_>, _>>()?;

    let mut m_stmt = conn.prepare(
        "SELECT id, media_type, archive_path, mime_type, size_bytes, original_filename, sha256 FROM media_assets WHERE quiz_id = ?1",
    )?;
    let media_assets = m_stmt
        .query_map([&id_str], |r| {
            let id_s: String = r.get(0)?;
            let mt_s: String = r.get(1)?;
            Ok(MediaAsset {
                id: Uuid::parse_str(&id_s).unwrap_or_else(|_| Uuid::new_v4()),
                media_type: str_to_media_type(&mt_s),
                path: r.get(2)?,
                mime_type: r.get(3)?,
                size_bytes: r.get::<_, i64>(4)? as u64,
                original_filename: r.get(5)?,
                sha256: r.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    Ok(Quiz {
        id: quiz_id,
        title: row.0,
        description: row.1,
        author: row.2,
        category: row.3,
        tags,
        cover_media_id,
        status: str_to_status(&row.5),
        language: row.6,
        settings,
        questions,
        media_assets,
        created_at,
        updated_at,
        schema_version: row.8,
    })
}

/// Lists quiz summaries ordered by most recently updated.
pub fn list_quizzes(
    conn: &Connection,
    include_archived: bool,
) -> Result<Vec<QuizSummary>, StorageError> {
    let sql = if include_archived {
        r#"
        SELECT q.id, q.title, q.description, c.name, q.status,
               (SELECT COUNT(*) FROM questions qs WHERE qs.quiz_id = q.id) AS qcount,
               q.is_favorite, q.is_archived, q.updated_at
        FROM quizzes q
        LEFT JOIN categories c ON c.id = q.category_id
        ORDER BY q.updated_at DESC
        "#
    } else {
        r#"
        SELECT q.id, q.title, q.description, c.name, q.status,
               (SELECT COUNT(*) FROM questions qs WHERE qs.quiz_id = q.id) AS qcount,
               q.is_favorite, q.is_archived, q.updated_at
        FROM quizzes q
        LEFT JOIN categories c ON c.id = q.category_id
        WHERE q.is_archived = 0
        ORDER BY q.updated_at DESC
        "#
    };

    let mut stmt = conn.prepare(sql)?;
    let rows = stmt
        .query_map([], |r| {
            let id_s: String = r.get(0)?;
            let status_s: String = r.get(4)?;
            let updated_s: String = r.get(8)?;
            Ok(QuizSummary {
                id: Uuid::parse_str(&id_s).unwrap_or_else(|_| Uuid::new_v4()),
                title: r.get(1)?,
                description: r.get(2)?,
                category: r.get(3)?,
                status: str_to_status(&status_s),
                question_count: r.get::<_, i64>(5)? as usize,
                is_favorite: r.get::<_, i32>(6)? != 0,
                is_archived: r.get::<_, i32>(7)? != 0,
                updated_at: DateTime::parse_from_rfc3339(&updated_s)
                    .map(|dt| dt.with_timezone(&Utc))
                    .unwrap_or_else(|_| Utc::now()),
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    Ok(rows)
}

pub fn set_quiz_favorite(
    conn: &Connection,
    quiz_id: Uuid,
    favorite: bool,
) -> Result<(), StorageError> {
    let affected = conn.execute(
        "UPDATE quizzes SET is_favorite = ?1 WHERE id = ?2",
        params![i32::from(favorite), quiz_id.to_string()],
    )?;
    if affected == 0 {
        return Err(StorageError::NotFound(format!("Quiz {quiz_id}")));
    }
    Ok(())
}

pub fn set_quiz_archived(
    conn: &Connection,
    quiz_id: Uuid,
    archived: bool,
) -> Result<(), StorageError> {
    let affected = conn.execute(
        "UPDATE quizzes SET is_archived = ?1 WHERE id = ?2",
        params![i32::from(archived), quiz_id.to_string()],
    )?;
    if affected == 0 {
        return Err(StorageError::NotFound(format!("Quiz {quiz_id}")));
    }
    Ok(())
}

pub fn delete_quiz(conn: &Connection, quiz_id: Uuid) -> Result<(), StorageError> {
    let affected = conn.execute("DELETE FROM quizzes WHERE id = ?1", [quiz_id.to_string()])?;
    if affected == 0 {
        return Err(StorageError::NotFound(format!("Quiz {quiz_id}")));
    }
    Ok(())
}

/// Saves binary media asset bytes linked to a quiz.
pub fn save_media_asset(
    conn: &Connection,
    quiz_id: Option<Uuid>,
    asset: &MediaAsset,
    bytes: &[u8],
) -> Result<(), StorageError> {
    conn.execute(
        r#"
        INSERT INTO media_assets (
            id, quiz_id, media_type, archive_path, mime_type,
            size_bytes, original_filename, sha256, data, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
        ON CONFLICT(id) DO UPDATE SET
            archive_path = excluded.archive_path,
            mime_type = excluded.mime_type,
            size_bytes = excluded.size_bytes,
            original_filename = excluded.original_filename,
            sha256 = excluded.sha256,
            data = excluded.data
        "#,
        params![
            asset.id.to_string(),
            quiz_id.map(|u| u.to_string()),
            media_type_to_str(asset.media_type),
            asset.path,
            asset.mime_type,
            asset.size_bytes as i64,
            asset.original_filename,
            asset.sha256,
            bytes,
            Utc::now().to_rfc3339(),
        ],
    )?;
    Ok(())
}

pub fn load_media_bytes(conn: &Connection, asset_id: Uuid) -> Result<Vec<u8>, StorageError> {
    conn.query_row(
        "SELECT data FROM media_assets WHERE id = ?1",
        [asset_id.to_string()],
        |r| r.get(0),
    )
    .optional()?
    .ok_or_else(|| StorageError::NotFound(format!("MediaAsset {asset_id}")))
}

pub fn record_recent_activity(
    conn: &Connection,
    target_id: &str,
    target_kind: &str,
    title: &str,
    file_path: Option<&str>,
) -> Result<(), StorageError> {
    conn.execute(
        "DELETE FROM recent_activity WHERE target_id = ?1 AND target_kind = ?2",
        params![target_id, target_kind],
    )?;
    conn.execute(
        "INSERT INTO recent_activity (id, target_id, target_kind, title, file_path, accessed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            Uuid::new_v4().to_string(),
            target_id,
            target_kind,
            title,
            file_path,
            Utc::now().to_rfc3339(),
        ],
    )?;
    Ok(())
}

pub fn list_recent_activity(
    conn: &Connection,
    limit: usize,
) -> Result<Vec<RecentActivityItem>, StorageError> {
    let mut stmt = conn.prepare(
        "SELECT id, target_id, target_kind, title, file_path, accessed_at FROM recent_activity ORDER BY accessed_at DESC LIMIT ?1",
    )?;
    let items = stmt
        .query_map([limit as i64], |r| {
            let id_s: String = r.get(0)?;
            let accessed_s: String = r.get(5)?;
            Ok(RecentActivityItem {
                id: Uuid::parse_str(&id_s).unwrap_or_else(|_| Uuid::new_v4()),
                target_id: r.get(1)?,
                target_kind: r.get(2)?,
                title: r.get(3)?,
                file_path: r.get(4)?,
                accessed_at: DateTime::parse_from_rfc3339(&accessed_s)
                    .map(|dt| dt.with_timezone(&Utc))
                    .unwrap_or_else(|_| Utc::now()),
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(items)
}

pub fn save_template(
    conn: &Connection,
    title: &str,
    category: &str,
    description: Option<&str>,
    quiz: &Quiz,
) -> Result<Uuid, StorageError> {
    let id = Uuid::new_v4();
    let quiz_json = serde_json::to_string(quiz)?;
    conn.execute(
        "INSERT INTO templates (id, title, category, description, quiz_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            id.to_string(),
            title,
            category,
            description,
            quiz_json,
            Utc::now().to_rfc3339(),
        ],
    )?;
    Ok(id)
}

pub fn list_templates(conn: &Connection) -> Result<Vec<QuizTemplateRecord>, StorageError> {
    let mut stmt = conn.prepare(
        "SELECT id, title, category, description, quiz_json, created_at FROM templates ORDER BY created_at DESC",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
            ))
        })?
        .map(|res| {
            let (id_s, title, category, description, quiz_json, created_s) = res?;
            let quiz: Quiz = serde_json::from_str(&quiz_json)?;
            Ok::<_, StorageError>(QuizTemplateRecord {
                id: Uuid::parse_str(&id_s).unwrap_or_else(|_| Uuid::new_v4()),
                title,
                category,
                description,
                quiz,
                created_at: DateTime::parse_from_rfc3339(&created_s)
                    .map(|dt| dt.with_timezone(&Utc))
                    .unwrap_or_else(|_| Utc::now()),
            })
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn load_template(
    conn: &Connection,
    template_id: Uuid,
) -> Result<QuizTemplateRecord, StorageError> {
    let row = conn
        .query_row(
            "SELECT id, title, category, description, quiz_json, created_at FROM templates WHERE id = ?1",
            [template_id.to_string()],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| StorageError::NotFound(format!("Template {template_id}")))?;

    let quiz: Quiz = serde_json::from_str(&row.4)?;
    Ok(QuizTemplateRecord {
        id: Uuid::parse_str(&row.0).unwrap_or(template_id),
        title: row.1,
        category: row.2,
        description: row.3,
        quiz,
        created_at: DateTime::parse_from_rfc3339(&row.5)
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
    })
}

pub fn list_all_media_assets(conn: &Connection) -> Result<Vec<MediaAsset>, StorageError> {
    let mut stmt = conn.prepare(
        "SELECT id, media_type, archive_path, mime_type, size_bytes, original_filename, sha256 FROM media_assets ORDER BY created_at DESC",
    )?;
    let rows = stmt
        .query_map([], |r| {
            let id_s: String = r.get(0)?;
            let mt_s: String = r.get(1)?;
            Ok(MediaAsset {
                id: Uuid::parse_str(&id_s).unwrap_or_else(|_| Uuid::new_v4()),
                media_type: str_to_media_type(&mt_s),
                path: r.get(2)?,
                mime_type: r.get(3)?,
                size_bytes: r.get::<_, i64>(4)? as u64,
                original_filename: r.get(5)?,
                sha256: r.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn delete_media_asset(conn: &Connection, asset_id: Uuid) -> Result<(), StorageError> {
    let affected = conn.execute(
        "DELETE FROM media_assets WHERE id = ?1",
        [asset_id.to_string()],
    )?;
    if affected == 0 {
        return Err(StorageError::NotFound(format!("MediaAsset {asset_id}")));
    }
    Ok(())
}

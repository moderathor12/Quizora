use crate::StorageError;
use chrono::{DateTime, Utc};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionParticipantInput {
    pub id: Uuid,
    pub name: String,
    pub participant_type: String,
    pub color: Option<String>,
    pub total_score: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionResultInput {
    pub participant_id: Uuid,
    pub question_id: Uuid,
    pub selected_answers: Vec<String>,
    pub is_correct: bool,
    pub points_earned: u32,
    pub response_time_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionSummaryRecord {
    pub id: Uuid,
    pub package_id: Uuid,
    pub quiz_title: String,
    pub game_mode: String,
    pub total_score: u32,
    pub completed_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct SaveSessionInput<'a> {
    pub session_id: Uuid,
    pub package_id: Uuid,
    pub quiz_title: &'a str,
    pub game_mode: &'a str,
    pub started_at: DateTime<Utc>,
    pub completed_at: DateTime<Utc>,
    pub participants: &'a [SessionParticipantInput],
    pub results: &'a [QuestionResultInput],
}

/// Persists a completed Viewer session, participants, and question results in one transaction.
pub fn save_session(
    conn: &mut Connection,
    input: &SaveSessionInput<'_>,
) -> Result<(), StorageError> {
    let tx = conn.transaction()?;
    let total_score: u32 = input.participants.iter().map(|p| p.total_score).sum();

    tx.execute(
        r#"
        INSERT INTO sessions (id, package_id, quiz_title, game_mode, started_at, completed_at, total_score, status)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'completed')
        "#,
        params![
            input.session_id.to_string(),
            input.package_id.to_string(),
            input.quiz_title,
            input.game_mode,
            input.started_at.to_rfc3339(),
            input.completed_at.to_rfc3339(),
            total_score,
        ],
    )?;

    for p in input.participants {
        tx.execute(
            "INSERT INTO session_participants (id, session_id, name, participant_type, color, total_score) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                p.id.to_string(),
                input.session_id.to_string(),
                p.name,
                p.participant_type,
                p.color,
                p.total_score,
            ],
        )?;
    }

    for r in input.results {
        let selected_json = serde_json::to_string(&r.selected_answers)?;
        tx.execute(
            "INSERT INTO question_results (session_id, participant_id, question_id, selected_answers, is_correct, points_earned, response_time_ms) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                input.session_id.to_string(),
                r.participant_id.to_string(),
                r.question_id.to_string(),
                selected_json,
                i32::from(r.is_correct),
                r.points_earned,
                r.response_time_ms as i64,
            ],
        )?;
    }

    tx.commit()?;
    Ok(())
}

pub fn list_recent_sessions(
    conn: &Connection,
    limit: usize,
) -> Result<Vec<SessionSummaryRecord>, StorageError> {
    let mut stmt = conn.prepare(
        "SELECT id, package_id, quiz_title, game_mode, total_score, completed_at FROM sessions ORDER BY created_at DESC LIMIT ?1",
    )?;
    let rows = stmt
        .query_map([limit as i64], |r| {
            let id_s: String = r.get(0)?;
            let pkg_s: String = r.get(1)?;
            let comp_s: String = r.get(5)?;
            Ok(SessionSummaryRecord {
                id: Uuid::parse_str(&id_s).unwrap_or_else(|_| Uuid::new_v4()),
                package_id: Uuid::parse_str(&pkg_s).unwrap_or_else(|_| Uuid::new_v4()),
                quiz_title: r.get(2)?,
                game_mode: r.get(3)?,
                total_score: r.get::<_, i64>(4)? as u32,
                completed_at: DateTime::parse_from_rfc3339(&comp_s)
                    .map(|dt| dt.with_timezone(&Utc))
                    .unwrap_or_else(|_| Utc::now()),
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

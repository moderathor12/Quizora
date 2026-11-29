use crate::quizx;
use crate::AppState;
use tauri::{Manager, State};
use serde::{Deserialize, Serialize};

#[tauri::command]
pub fn open_quizx_file(path: String) -> Result<quizx::OpenQuizxResponse, String> {
    quizx::open_quizx_package(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_startup_file(state: State<AppState>) -> Option<String> {
    state.startup_file.lock().unwrap().clone()
}

#[derive(Deserialize)]
pub struct ParticipantPayload {
    pub id: String,
    pub name: String,
    #[serde(rename = "participantType")]
    pub participant_type: String,
    pub color: Option<String>,
    #[serde(rename = "totalScore")]
    pub total_score: i64,
}

#[derive(Deserialize)]
pub struct QuestionResultPayload {
    #[serde(rename = "participantId")]
    pub participant_id: String,
    #[serde(rename = "questionId")]
    pub question_id: String,
    #[serde(rename = "selectedAnswers")]
    pub selected_answers: String,
    #[serde(rename = "isCorrect")]
    pub is_correct: bool,
    #[serde(rename = "pointsEarned")]
    pub points_earned: i64,
    #[serde(rename = "responseTimeMs")]
    pub response_time_ms: i64,
}

#[derive(Deserialize)]
pub struct SaveSessionPayload {
    pub id: String,
    #[serde(rename = "packageId")]
    pub package_id: String,
    #[serde(rename = "quizTitle")]
    pub quiz_title: String,
    #[serde(rename = "gameMode")]
    pub game_mode: String,
    #[serde(rename = "startedAt")]
    pub started_at: String,
    #[serde(rename = "completedAt")]
    pub completed_at: String,
    #[serde(rename = "totalScore")]
    pub total_score: i64,
    pub status: String,
    pub participants: Vec<ParticipantPayload>,
    #[serde(rename = "questionResults")]
    pub question_results: Vec<QuestionResultPayload>,
}

#[tauri::command]
pub fn save_game_session(
    state: State<AppState>,
    payload: SaveSessionPayload,
) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;

    db.execute(
        "INSERT OR REPLACE INTO sessions (id, package_id, quiz_title, game_mode, started_at, completed_at, total_score, status) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        rusqlite::params![
            payload.id, payload.package_id, payload.quiz_title, payload.game_mode,
            payload.started_at, payload.completed_at, payload.total_score, payload.status
        ],
    ).map_err(|e| e.to_string())?;

    for p in &payload.participants {
        db.execute(
            "INSERT OR REPLACE INTO session_participants (id, session_id, name, participant_type, color, total_score) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            rusqlite::params![p.id, payload.id, p.name, p.participant_type, p.color, p.total_score],
        ).map_err(|e| e.to_string())?;
    }

    for qr in &payload.question_results {
        db.execute(
            "INSERT INTO question_results (session_id, participant_id, question_id, selected_answers, is_correct, points_earned, response_time_ms) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                payload.id, qr.participant_id, qr.question_id,
                qr.selected_answers, qr.is_correct as i64, qr.points_earned, qr.response_time_ms
            ],
        ).map_err(|e| e.to_string())?;
    }

    Ok(())
}

#[derive(Serialize)]
pub struct SessionSummary {
    pub id: String,
    #[serde(rename = "packageId")]
    pub package_id: String,
    #[serde(rename = "quizTitle")]
    pub quiz_title: String,
    #[serde(rename = "gameMode")]
    pub game_mode: String,
    #[serde(rename = "startedAt")]
    pub started_at: String,
    #[serde(rename = "completedAt")]
    pub completed_at: String,
    #[serde(rename = "totalScore")]
    pub total_score: i64,
    #[serde(rename = "participantCount")]
    pub participant_count: i64,
    pub status: String,
}

#[tauri::command]
pub fn list_session_history(
    state: State<AppState>,
    limit: Option<i64>,
) -> Result<Vec<SessionSummary>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    let lim = limit.unwrap_or(50);

    let mut stmt = db.prepare(
        r#"SELECT s.id, s.package_id, s.quiz_title, s.game_mode,
                  s.started_at, s.completed_at, s.total_score, s.status,
                  COUNT(sp.id) as participant_count
           FROM sessions s
           LEFT JOIN session_participants sp ON sp.session_id = s.id
           GROUP BY s.id
           ORDER BY s.created_at DESC
           LIMIT ?1"#
    ).map_err(|e| e.to_string())?;

    let sessions = stmt.query_map(rusqlite::params![lim], |row| {
        Ok(SessionSummary {
            id: row.get(0)?,
            package_id: row.get(1)?,
            quiz_title: row.get(2)?,
            game_mode: row.get(3)?,
            started_at: row.get(4)?,
            completed_at: row.get(5)?,
            total_score: row.get(6)?,
            status: row.get(7)?,
            participant_count: row.get(8)?,
        })
    }).map_err(|e| e.to_string())?
    .filter_map(|r| r.ok())
    .collect();

    Ok(sessions)
}

#[tauri::command]
pub fn get_session_detail(
    state: State<AppState>,
    #[allow(non_snake_case)]
    sessionId: String,
) -> Result<Option<serde_json::Value>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;

    let session_opt: Option<(String, String, String, String, i64)> = db.query_row(
        "SELECT quiz_title, game_mode, started_at, completed_at, total_score FROM sessions WHERE id = ?1",
        rusqlite::params![sessionId],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
    ).ok();

    let Some((quiz_title, game_mode, started_at, completed_at, _total_score)) = session_opt else {
        return Ok(None);
    };

    let mut pstmt = db.prepare(
        "SELECT id, name, participant_type, color, total_score FROM session_participants WHERE session_id = ?1 ORDER BY total_score DESC"
    ).map_err(|e| e.to_string())?;

    let participants: Vec<serde_json::Value> = pstmt
        .query_map(rusqlite::params![sessionId], |row| {
            let id: String = row.get(0)?;
            let name: String = row.get(1)?;
            let ptype: String = row.get(2)?;
            let color: Option<String> = row.get(3)?;
            let score: i64 = row.get(4)?;
            Ok((id, name, ptype, color, score))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .map(|(id, name, ptype, color, score)| {
            serde_json::json!({
                "participant": { "id": id, "name": name, "type": ptype, "color": color, "score": score },
                "rank": 0,
                "totalScore": score,
                "correctAnswers": 0,
                "incorrectAnswers": 0,
                "accuracyPercent": 0,
                "answers": []
            })
        })
        .collect();

    let mut qstmt = db.prepare(
        "SELECT participant_id, question_id, selected_answers, is_correct, points_earned, response_time_ms FROM question_results WHERE session_id = ?1"
    ).map_err(|e| e.to_string())?;

    let q_results: Vec<serde_json::Value> = qstmt
        .query_map(rusqlite::params![sessionId], |row| {
            let pid: String = row.get(0)?;
            let qid: String = row.get(1)?;
            let sel: String = row.get(2)?;
            let correct: bool = row.get::<_, i64>(3)? != 0;
            let pts: i64 = row.get(4)?;
            let ms: i64 = row.get(5)?;
            Ok((pid, qid, sel, correct, pts, ms))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .map(|(pid, qid, sel, correct, pts, ms)| {
            serde_json::json!({
                "participantId": pid,
                "questionId": qid,
                "selectedAnswers": serde_json::from_str::<serde_json::Value>(&sel).unwrap_or(serde_json::json!([])),
                "isCorrect": correct,
                "pointsEarned": pts,
                "responseTimeMs": ms,
                "submittedAt": ""
            })
        })
        .collect();

    let result = serde_json::json!({
        "sessionId": sessionId,
        "quizTitle": quiz_title,
        "gameMode": game_mode,
        "startedAt": started_at,
        "completedAt": completed_at,
        "totalQuestions": 0,
        "participantResults": participants,
        "questionResults": q_results
    });

    Ok(Some(result))
}

#[tauri::command]
pub fn delete_session(
    state: State<AppState>,
    #[allow(non_snake_case)]
    sessionId: String,
) -> Result<(), String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.execute("DELETE FROM sessions WHERE id = ?1", rusqlite::params![sessionId])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn export_csv_file(
    app: tauri::AppHandle,
    #[allow(non_snake_case)]
    defaultName: String,
    content: String,
) -> Result<String, String> {
    let downloads_dir = app.path().download_dir()
        .unwrap_or_else(|_| std::path::PathBuf::from("."));

    let safe_name: String = defaultName.chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' || c == '.' { c } else { '_' })
        .collect();

    let file_path = downloads_dir.join(&safe_name);
    std::fs::write(&file_path, content.as_bytes())
        .map_err(|e| e.to_string())?;

    Ok(file_path.to_string_lossy().to_string())
}

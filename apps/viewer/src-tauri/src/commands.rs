use crate::quizx;
use crate::AppState;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use tauri::State;

#[tauri::command]
pub fn open_quizx_file(path: String) -> Result<quizx::OpenQuizxResponse, String> {
    let canonical = std::fs::canonicalize(&path)
        .map_err(|e| format!("Invalid file path: {}", e))?;
    let is_quizx = canonical
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("quizx"))
        .unwrap_or(false);
    if !is_quizx {
        return Err("Only .quizx files are supported".to_string());
    }
    let canonical_str = canonical.to_string_lossy().to_string();
    quizx::open_quizx_package(&canonical_str).map_err(|e| e.to_string())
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

pub fn save_game_session_db(
    db: &mut rusqlite::Connection,
    payload: &SaveSessionPayload,
) -> Result<(), String> {
    let tx = db.transaction().map_err(|e| e.to_string())?;

    tx.execute(
        "INSERT OR REPLACE INTO sessions (id, package_id, quiz_title, game_mode, started_at, completed_at, total_score, status) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        rusqlite::params![
            payload.id, payload.package_id, payload.quiz_title, payload.game_mode,
            payload.started_at, payload.completed_at, payload.total_score, payload.status
        ],
    ).map_err(|e| e.to_string())?;

    for p in &payload.participants {
        tx.execute(
            "INSERT OR REPLACE INTO session_participants (id, session_id, name, participant_type, color, total_score) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            rusqlite::params![p.id, payload.id, p.name, p.participant_type, p.color, p.total_score],
        ).map_err(|e| e.to_string())?;
    }

    for qr in &payload.question_results {
        tx.execute(
            "INSERT INTO question_results (session_id, participant_id, question_id, selected_answers, is_correct, points_earned, response_time_ms) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                payload.id, qr.participant_id, qr.question_id,
                qr.selected_answers, qr.is_correct as i64, qr.points_earned, qr.response_time_ms
            ],
        ).map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn save_game_session(
    state: State<AppState>,
    payload: SaveSessionPayload,
) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|e| e.to_string())?;
    save_game_session_db(&mut db, &payload)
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

pub fn get_session_detail_db(
    db: &rusqlite::Connection,
    session_id: &str,
) -> Result<Option<serde_json::Value>, String> {
    let session_opt: Option<(String, String, String, String, i64)> = db.query_row(
        "SELECT quiz_title, game_mode, started_at, completed_at, total_score FROM sessions WHERE id = ?1",
        rusqlite::params![session_id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
    ).ok();

    let Some((quiz_title, game_mode, started_at, completed_at, _total_score)) = session_opt else {
        return Ok(None);
    };

    let mut pstmt = db.prepare(
        "SELECT id, name, participant_type, color, total_score FROM session_participants WHERE session_id = ?1 ORDER BY total_score DESC, name ASC"
    ).map_err(|e| e.to_string())?;

    let participant_rows: Vec<(String, String, String, Option<String>, i64)> = pstmt
        .query_map(rusqlite::params![session_id], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut qstmt = db.prepare(
        "SELECT participant_id, question_id, selected_answers, is_correct, points_earned, response_time_ms FROM question_results WHERE session_id = ?1 ORDER BY id ASC"
    ).map_err(|e| e.to_string())?;

    let q_rows: Vec<(String, String, String, bool, i64, i64)> = qstmt
        .query_map(rusqlite::params![session_id], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get::<_, i64>(3)? != 0,
                row.get(4)?,
                row.get(5)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut distinct_questions: HashSet<String> = HashSet::new();
    let mut answers_by_participant: HashMap<String, Vec<serde_json::Value>> = HashMap::new();
    let mut stats_by_participant: HashMap<String, (i64, i64)> = HashMap::new();
    let mut q_results: Vec<serde_json::Value> = Vec::with_capacity(q_rows.len());

    for (pid, qid, sel, correct, pts, ms) in q_rows {
        distinct_questions.insert(qid.clone());
        let answer_json = serde_json::json!({
            "participantId": pid,
            "questionId": qid,
            "selectedAnswers": serde_json::from_str::<serde_json::Value>(&sel).unwrap_or(serde_json::json!([])),
            "isCorrect": correct,
            "pointsEarned": pts,
            "responseTimeMs": ms,
            "submittedAt": ""
        });
        let entry = stats_by_participant.entry(pid.clone()).or_insert((0, 0));
        if correct {
            entry.0 += 1;
        } else {
            entry.1 += 1;
        }
        answers_by_participant.entry(pid).or_default().push(answer_json.clone());
        q_results.push(answer_json);
    }

    let mut participants: Vec<serde_json::Value> = Vec::with_capacity(participant_rows.len());
    let mut prev_score: Option<i64> = None;
    let mut current_rank: i64 = 0;

    for (idx, (id, name, ptype, color, score)) in participant_rows.into_iter().enumerate() {
        if prev_score != Some(score) {
            current_rank = (idx as i64) + 1;
            prev_score = Some(score);
        }
        let (correct_count, incorrect_count) = stats_by_participant.get(&id).copied().unwrap_or((0, 0));
        let total_answered = correct_count + incorrect_count;
        let accuracy_percent = if total_answered > 0 {
            ((correct_count as f64 / total_answered as f64) * 100.0).round() as i64
        } else {
            0
        };
        let p_answers = answers_by_participant.remove(&id).unwrap_or_default();

        participants.push(serde_json::json!({
            "participant": { "id": id, "name": name, "type": ptype, "color": color, "score": score },
            "rank": current_rank,
            "totalScore": score,
            "correctAnswers": correct_count,
            "incorrectAnswers": incorrect_count,
            "accuracyPercent": accuracy_percent,
            "answers": p_answers
        }));
    }

    let result = serde_json::json!({
        "sessionId": session_id,
        "quizTitle": quiz_title,
        "gameMode": game_mode,
        "startedAt": started_at,
        "completedAt": completed_at,
        "totalQuestions": distinct_questions.len(),
        "participantResults": participants,
        "questionResults": q_results
    });

    Ok(Some(result))
}

#[tauri::command]
pub fn get_session_detail(
    state: State<AppState>,
    #[allow(non_snake_case)]
    sessionId: String,
) -> Result<Option<serde_json::Value>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    get_session_detail_db(&db, &sessionId)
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
    let downloads_dir = tauri::Manager::path(&app)
        .download_dir()
        .unwrap_or_else(|_| std::path::PathBuf::from("."));

    let safe_name: String = defaultName.chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' || c == '.' { c } else { '_' })
        .collect();

    let file_path = downloads_dir.join(&safe_name);
    std::fs::write(&file_path, content.as_bytes())
        .map_err(|e| e.to_string())?;

    Ok(file_path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn sample_payload(session_id: &str) -> SaveSessionPayload {
        SaveSessionPayload {
            id: session_id.to_string(),
            package_id: "pkg-1".to_string(),
            quiz_title: "Science Quiz".to_string(),
            game_mode: "classic".to_string(),
            started_at: "2026-01-01T10:00:00Z".to_string(),
            completed_at: "2026-01-01T10:05:00Z".to_string(),
            total_score: 200,
            status: "completed".to_string(),
            participants: vec![
                ParticipantPayload {
                    id: "p1".to_string(),
                    name: "Alice".to_string(),
                    participant_type: "individual".to_string(),
                    color: Some("#ff0000".to_string()),
                    total_score: 200,
                },
                ParticipantPayload {
                    id: "p2".to_string(),
                    name: "Bob".to_string(),
                    participant_type: "individual".to_string(),
                    color: Some("#00ff00".to_string()),
                    total_score: 200,
                },
                ParticipantPayload {
                    id: "p3".to_string(),
                    name: "Carol".to_string(),
                    participant_type: "individual".to_string(),
                    color: None,
                    total_score: 100,
                },
            ],
            question_results: vec![
                QuestionResultPayload {
                    participant_id: "p1".to_string(),
                    question_id: "q1".to_string(),
                    selected_answers: "[\"a\"]".to_string(),
                    is_correct: true,
                    points_earned: 100,
                    response_time_ms: 1200,
                },
                QuestionResultPayload {
                    participant_id: "p1".to_string(),
                    question_id: "q2".to_string(),
                    selected_answers: "[\"b\"]".to_string(),
                    is_correct: true,
                    points_earned: 100,
                    response_time_ms: 1500,
                },
                QuestionResultPayload {
                    participant_id: "p2".to_string(),
                    question_id: "q1".to_string(),
                    selected_answers: "[\"a\"]".to_string(),
                    is_correct: true,
                    points_earned: 100,
                    response_time_ms: 1400,
                },
                QuestionResultPayload {
                    participant_id: "p2".to_string(),
                    question_id: "q2".to_string(),
                    selected_answers: "[\"b\"]".to_string(),
                    is_correct: true,
                    points_earned: 100,
                    response_time_ms: 1600,
                },
                QuestionResultPayload {
                    participant_id: "p3".to_string(),
                    question_id: "q1".to_string(),
                    selected_answers: "[\"a\"]".to_string(),
                    is_correct: true,
                    points_earned: 100,
                    response_time_ms: 2000,
                },
                QuestionResultPayload {
                    participant_id: "p3".to_string(),
                    question_id: "q2".to_string(),
                    selected_answers: "[\"c\"]".to_string(),
                    is_correct: false,
                    points_earned: 0,
                    response_time_ms: 2500,
                },
            ],
        }
    }

    #[test]
    fn test_save_game_session_transactional_commit_and_detail() {
        let mut db = crate::db::initialize_db(Path::new(":memory:")).unwrap();
        let payload = sample_payload("sess-1");
        save_game_session_db(&mut db, &payload).expect("save should succeed");

        let detail = get_session_detail_db(&db, "sess-1")
            .expect("query should succeed")
            .expect("session should exist");

        assert_eq!(detail["sessionId"], "sess-1");
        assert_eq!(detail["totalQuestions"], 2);
        assert_eq!(detail["questionResults"].as_array().unwrap().len(), 6);

        let prs = detail["participantResults"].as_array().unwrap();
        assert_eq!(prs.len(), 3);

        // Alice & Bob tied at 200 -> rank 1, 1; Carol at 100 -> rank 3
        assert_eq!(prs[0]["participant"]["name"], "Alice");
        assert_eq!(prs[0]["rank"], 1);
        assert_eq!(prs[0]["correctAnswers"], 2);
        assert_eq!(prs[0]["incorrectAnswers"], 0);
        assert_eq!(prs[0]["accuracyPercent"], 100);
        assert_eq!(prs[0]["answers"].as_array().unwrap().len(), 2);

        assert_eq!(prs[1]["participant"]["name"], "Bob");
        assert_eq!(prs[1]["rank"], 1);
        assert_eq!(prs[1]["accuracyPercent"], 100);

        assert_eq!(prs[2]["participant"]["name"], "Carol");
        assert_eq!(prs[2]["rank"], 3);
        assert_eq!(prs[2]["correctAnswers"], 1);
        assert_eq!(prs[2]["incorrectAnswers"], 1);
        assert_eq!(prs[2]["accuracyPercent"], 50);
        assert_eq!(prs[2]["answers"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn test_save_game_session_rollback_on_failure() {
        let mut db = crate::db::initialize_db(Path::new(":memory:")).unwrap();
        let mut initial = sample_payload("sess-initial");
        initial.question_results.clear();
        initial.participants.truncate(1);
        save_game_session_db(&mut db, &initial).expect("initial save should succeed");

        // Force failure on question_results insert so session + participant inserts must roll back
        db.execute("DROP TABLE question_results", []).unwrap();

        let failing = sample_payload("sess-failed");
        let res = save_game_session_db(&mut db, &failing);
        assert!(res.is_err());

        let failed_session_count: i64 = db
            .query_row("SELECT COUNT(*) FROM sessions WHERE id = 'sess-failed'", [], |r| r.get(0))
            .unwrap();
        let total_sessions: i64 = db
            .query_row("SELECT COUNT(*) FROM sessions", [], |r| r.get(0))
            .unwrap();
        let total_participants: i64 = db
            .query_row("SELECT COUNT(*) FROM session_participants", [], |r| r.get(0))
            .unwrap();

        assert_eq!(failed_session_count, 0);
        assert_eq!(total_sessions, 1);
        assert_eq!(total_participants, 1);
    }

    #[test]
    fn test_get_session_detail_incomplete_zero_answers() {
        let mut db = crate::db::initialize_db(Path::new(":memory:")).unwrap();
        let mut payload = sample_payload("sess-empty");
        payload.question_results.clear();
        save_game_session_db(&mut db, &payload).expect("save should succeed");

        let detail = get_session_detail_db(&db, "sess-empty")
            .unwrap()
            .expect("session should exist");

        assert_eq!(detail["totalQuestions"], 0);
        assert_eq!(detail["questionResults"].as_array().unwrap().len(), 0);

        let prs = detail["participantResults"].as_array().unwrap();
        assert_eq!(prs.len(), 3);
        assert_eq!(prs[0]["correctAnswers"], 0);
        assert_eq!(prs[0]["incorrectAnswers"], 0);
        assert_eq!(prs[0]["accuracyPercent"], 0);
        assert_eq!(prs[0]["answers"].as_array().unwrap().len(), 0);
        assert_eq!(prs[0]["rank"], 1);
        assert_eq!(prs[1]["rank"], 1);
        assert_eq!(prs[2]["rank"], 3);
    }

    #[test]
    fn test_open_quizx_file_rejects_non_quizx_extension() {
        let dir = std::env::temp_dir().join("quizora_cmd_tests");
        std::fs::create_dir_all(&dir).unwrap();
        let txt_path = dir.join(format!("not_quizx_{}.txt", std::process::id()));
        std::fs::write(&txt_path, b"hello").unwrap();

        let res = open_quizx_file(txt_path.to_string_lossy().to_string());
        let _ = std::fs::remove_file(&txt_path);
        assert!(res.is_err());
        assert!(res.unwrap_err().contains(".quizx"));
    }
}

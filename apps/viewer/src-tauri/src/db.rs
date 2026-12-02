use anyhow::{Context, Result};
use rusqlite::Connection;
use std::path::Path;

pub fn initialize_db(path: &Path) -> Result<Connection> {
    let conn = Connection::open(path)
        .with_context(|| format!("Cannot open SQLite database at {:?}", path))?;

    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;

    conn.execute_batch(r#"
        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY NOT NULL,
            package_id TEXT NOT NULL,
            quiz_title TEXT NOT NULL,
            game_mode TEXT NOT NULL,
            started_at TEXT NOT NULL,
            completed_at TEXT NOT NULL,
            total_score INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'completed',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS session_participants (
            id TEXT PRIMARY KEY NOT NULL,
            session_id TEXT NOT NULL,
            name TEXT NOT NULL,
            participant_type TEXT NOT NULL DEFAULT 'individual',
            color TEXT,
            total_score INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS question_results (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            participant_id TEXT NOT NULL,
            question_id TEXT NOT NULL,
            selected_answers TEXT NOT NULL DEFAULT '[]',
            is_correct INTEGER NOT NULL DEFAULT 0,
            points_earned INTEGER NOT NULL DEFAULT 0,
            response_time_ms INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_package ON sessions(package_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_created ON sessions(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_qresults_session ON question_results(session_id);
        CREATE INDEX IF NOT EXISTS idx_participants_session ON session_participants(session_id);
    "#).context("Failed to create database schema")?;

    Ok(conn)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_initialize_db_in_memory() {
        let conn = initialize_db(Path::new(":memory:")).expect("Failed to init in-memory DB");
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM sessions", [], |r| r.get(0))
            .expect("sessions table should exist");
        assert_eq!(count, 0);

        let p_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM session_participants", [], |r| r.get(0))
            .expect("session_participants table should exist");
        assert_eq!(p_count, 0);

        let q_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM question_results", [], |r| r.get(0))
            .expect("question_results table should exist");
        assert_eq!(q_count, 0);
    }
}

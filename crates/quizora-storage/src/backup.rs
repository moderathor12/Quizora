use crate::StorageError;
use rusqlite::backup::Backup;
use rusqlite::Connection;
use std::path::Path;
use std::time::Duration;

/// Creates an online, crash-safe SQLite backup at `dest_path` using atomic temp replacement.
pub fn backup_database(src: &Connection, dest_path: &Path) -> Result<(), StorageError> {
    let parent = dest_path.parent().unwrap_or_else(|| Path::new("."));
    std::fs::create_dir_all(parent).map_err(|e| {
        StorageError::Io(format!(
            "Failed to create backup directory {}: {e}",
            parent.display()
        ))
    })?;

    let tmp_path = parent.join(format!(".tmp-backup-{}.db", uuid::Uuid::new_v4()));
    {
        let mut dst = Connection::open(&tmp_path)?;
        let backup = Backup::new(src, &mut dst)?;
        backup.run_to_completion(64, Duration::from_millis(5), None)?;
    }

    if dest_path.exists() {
        std::fs::remove_file(dest_path)
            .map_err(|e| StorageError::Io(format!("Failed to replace backup: {e}")))?;
    }
    std::fs::rename(&tmp_path, dest_path)
        .map_err(|e| StorageError::Io(format!("Failed to finalize backup: {e}")))?;
    Ok(())
}

/// Restores a SQLite database from `backup_path` into `dest_conn` safely.
pub fn restore_database(
    backup_path: &Path,
    dest_conn: &mut Connection,
) -> Result<(), StorageError> {
    if !backup_path.exists() {
        return Err(StorageError::NotFound(backup_path.display().to_string()));
    }
    let src = Connection::open(backup_path)?;
    let integrity: String = src.query_row("PRAGMA integrity_check;", [], |r| r.get(0))?;
    if !integrity.eq_ignore_ascii_case("ok") {
        return Err(StorageError::Io(format!(
            "Backup failed integrity check: {integrity}"
        )));
    }
    let backup = Backup::new(&src, dest_conn)?;
    backup.run_to_completion(64, Duration::from_millis(5), None)?;
    Ok(())
}
